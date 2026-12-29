import { createHash } from 'node:crypto'
import type { BasePayload } from 'payload'
import { z } from 'zod'
import { getCached, setCached } from './cache'
import { fetchDirectionsRoute } from './directions'
import { searchPlaces } from './geocode'
import { generateStructuredJson, hasGeminiApiKey, GeminiError } from './gemini'
import { sceneryOptions, scenerySchema } from './scenery'
import { point, zone } from './schema'

export const routeSuggestInput = z.strictObject({
  originQuery: z.string().trim().min(2).max(100).optional(),
  originPoint: point.optional(),
  destinationQuery: z.string().trim().min(2).max(100).optional(),
  destinationPoint: point.optional(),
  startDate: z.iso.date(),
  dayCount: z.number().int().min(1).max(30),
  pace: z.enum(['relaxed', 'balanced', 'direct']).default('balanced'),
  interests: z.array(z.string().trim().max(50)).max(8).optional(),
  optimizeStopOrder: z.boolean().default(false),
})

export type RouteSuggestInput = z.infer<typeof routeSuggestInput>

const geminiDaySchema = z.strictObject({
  city: z.string().trim().min(1).max(100),
  region: z.string().trim().min(1).max(100),
  title: z.string().trim().min(1).max(100),
  sceneKey: z.string().trim().max(60).optional(),
  scenery: scenerySchema.optional().catch(undefined),
  rationale: z.string().trim().max(300).optional(),
})

const geminiRouteSchema = z.strictObject({
  title: z.string().trim().min(1).max(100),
  rationale: z.string().trim().max(500),
  days: z.array(geminiDaySchema),
})

function addDaysToDate(isoDate: string, daysToAdd: number): string {
  const d = new Date(isoDate + 'T00:00:00Z')
  d.setUTCDate(d.getUTCDate() + daysToAdd)
  return d.toISOString().slice(0, 10)
}

export type SuggestedRouteResult = {
  title: string
  origin: string
  originPoint: [number, number]
  days: Array<{
    id: string
    date: string
    city: string
    region: string
    timeZone: string
    center: [number, number]
    sceneKey?: string
    scenery?: z.infer<typeof scenerySchema>
  }>
  route: {
    type: 'LineString'
    coordinates: [number, number][]
  }
  plannedDistanceM: number
  durationS: number
  rationale: string
}

export async function suggestRoute(
  input: RouteSuggestInput,
  payload?: BasePayload,
  signal?: AbortSignal,
): Promise<SuggestedRouteResult> {
  const parsed = routeSuggestInput.parse(input)

  let originName = parsed.originQuery || ''
  let originPoint = parsed.originPoint

  if (!originPoint) {
    if (!parsed.originQuery) {
      throw new GeminiError('Origin query or coordinate point is required.', 422)
    }
    const matches = await searchPlaces(parsed.originQuery)
    if (!matches.length) {
      throw new GeminiError(`Could not find origin place: ${parsed.originQuery}`, 422)
    }
    originPoint = [matches[0].longitude, matches[0].latitude]
    originName = matches[0].name + (matches[0].region ? `, ${matches[0].region}` : '')
  }

  let destName = parsed.destinationQuery || ''
  let destPoint = parsed.destinationPoint

  if (!destPoint) {
    if (!parsed.destinationQuery) {
      throw new GeminiError('Destination query or coordinate point is required.', 422)
    }
    const matches = await searchPlaces(parsed.destinationQuery)
    if (!matches.length) {
      throw new GeminiError(`Could not find destination place: ${parsed.destinationQuery}`, 422)
    }
    destPoint = [matches[0].longitude, matches[0].latitude]
    destName = matches[0].name + (matches[0].region ? `, ${matches[0].region}` : '')
  }

  const cacheKey =
    payload &&
    'route-suggest:' +
      createHash('sha256')
        .update(
          `${originPoint.join(',')}:${destPoint.join(',')}:${parsed.startDate}:${parsed.dayCount}:${parsed.pace}:${parsed.interests?.sort().join(',') || ''}`,
        )
        .digest('hex')

  if (payload && cacheKey) {
    const cached = await getCached<SuggestedRouteResult>(payload, cacheKey)
    if (cached) return cached
  }

  if (!hasGeminiApiKey()) {
    throw new GeminiError('AI route suggestions are not configured.', 503)
  }

  const prompt = [
    `Plan a ${parsed.dayCount}-day road trip itinerary for a traveler driving from ${originName} to ${destName}.`,
    `Start date: ${parsed.startDate}.`,
    `Pace: ${parsed.pace}.`,
    parsed.interests?.length ? `Traveler interests: ${parsed.interests.join(', ')}.` : '',
    `Provide exactly ${parsed.dayCount} day entries in geographical progression along the route. The final day must arrive at ${destName}.`,
    `Return JSON with "title", "rationale", and "days" (an array of exactly ${parsed.dayCount} items with "city", "region", "title", "sceneKey", "scenery", and "rationale"). For each day, include scenery with terrain, horizon, water, vegetation, architecture, accent, and palette using these allowed values: ${JSON.stringify(sceneryOptions)}.`,
  ]
    .filter(Boolean)
    .join('\n')

  const aiResult = await generateStructuredJson({
    system:
      'You are a road trip itinerary specialist. Return practical, realistic travel pacing with recognizable cities along major driving routes. Output valid JSON adhering strictly to the requested schema.',
    prompt,
    zodSchema: geminiRouteSchema,
    signal,
  })

  // Geocode proposed days to obtain verified center coordinates and timezone
  const days: SuggestedRouteResult['days'] = []
  const waypoints: [number, number][] = []

  for (let i = 0; i < aiResult.days.length; i++) {
    const day = aiResult.days[i]
    const date = addDaysToDate(parsed.startDate, i)
    const isLast = i === aiResult.days.length - 1

    let center: [number, number] = isLast ? destPoint : [0, 0]
    let timeZone = 'UTC'
    let city = day.city
    let region = day.region

    if (isLast) {
      center = destPoint
      const destMatches = await searchPlaces(`${destName}`).catch(() => [])
      if (destMatches[0]?.timeZone && zone.safeParse(destMatches[0].timeZone).success) {
        timeZone = destMatches[0].timeZone
      }
    } else {
      const matches = await searchPlaces(`${day.city}, ${day.region}`).catch(() => [])
      if (matches.length) {
        center = [matches[0].longitude, matches[0].latitude]
        city = matches[0].name
        region = matches[0].region || region
        if (matches[0].timeZone && zone.safeParse(matches[0].timeZone).success) {
          timeZone = matches[0].timeZone
        }
      } else {
        // Fallback interpolation along the line if geocoder fails for a specific town
        const ratio = (i + 1) / aiResult.days.length
        center = [
          Number((originPoint[0] + ratio * (destPoint[0] - originPoint[0])).toFixed(5)),
          Number((originPoint[1] + ratio * (destPoint[1] - originPoint[1])).toFixed(5)),
        ]
      }
    }

    waypoints.push(center)
    days.push({
      id: `day-${i + 1}`,
      date,
      city,
      region,
      timeZone,
      center,
      ...(day.sceneKey ? { sceneKey: day.sceneKey } : {}),
      ...(day.scenery ? { scenery: day.scenery } : {}),
    })
  }

  // Fetch real road geometry connecting [originPoint, ...waypoints]
  const routingPoints = [originPoint, ...waypoints]
  const directions = await fetchDirectionsRoute(routingPoints, { payload, signal })

  const result: SuggestedRouteResult = {
    title: aiResult.title || `${originName} to ${destName}`,
    origin: originName,
    originPoint,
    days,
    route: directions.route,
    plannedDistanceM: directions.distanceM,
    durationS: directions.durationS,
    rationale: aiResult.rationale,
  }

  if (payload && cacheKey) {
    await setCached(payload, cacheKey, 'gemini', result, 86400 * 3)
  }

  return result
}
