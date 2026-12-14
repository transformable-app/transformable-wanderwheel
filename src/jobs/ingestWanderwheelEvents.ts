import { createHash } from 'node:crypto'
import type { BasePayload, TaskConfig } from 'payload'
import { z } from 'zod'
import { getCached, setCached } from '@/lib/wanderwheel/cache'
import { searchPlaces } from '@/lib/wanderwheel/geocode'
import { generateStructuredJson, hasGeminiApiKey } from '@/lib/wanderwheel/gemini'
import { point, zone } from '@/lib/wanderwheel/schema'

export type IngestEventsInput = {
  city?: string
  region?: string
  windowDays?: number
  maxCities?: number
}

export type IngestEventsOutput = {
  ingestedCount: number
  citiesProcessed: string[]
}

const eventItemSchema = z.strictObject({
  title: z.string().trim().min(1).max(100),
  summary: z.string().trim().max(1000).optional(),
  startsAt: z.string(),
  endsAt: z.string(),
  venueOrAddress: z.string().trim().max(200).optional(),
  sourceUrl: z.string().trim().max(500).optional(),
  attribution: z.string().trim().max(100).optional(),
})

const geminiEventsResponseSchema = z.strictObject({
  events: z.array(eventItemSchema),
})

export async function runEventsIngestion(
  payload: BasePayload,
  input: IngestEventsInput = {},
): Promise<IngestEventsOutput> {
  if (!hasGeminiApiKey()) {
    payload.logger.warn({ msg: 'Skipping event ingestion: GEMINI_API_KEY is not configured.' })
    return { ingestedCount: 0, citiesProcessed: [] }
  }

  const windowDays = Math.max(1, Math.min(60, input.windowDays || 14))
  const maxCities = Math.max(1, Math.min(20, input.maxCities || 5))

  const today = new Date().toISOString().slice(0, 10)
  const endDateObj = new Date()
  endDateObj.setDate(endDateObj.getDate() + windowDays)
  const windowEnd = endDateObj.toISOString().slice(0, 10)

  type CityTarget = {
    city: string
    region: string
    timeZone: string
    center: [number, number]
  }

  const targets: CityTarget[] = []

  if (input.city?.trim()) {
    const cityName = input.city.trim()
    const regionName = input.region?.trim() || ''
    const matches = await searchPlaces(`${cityName}, ${regionName}`).catch(() => [])
    if (matches.length) {
      targets.push({
        city: matches[0].name,
        region: matches[0].region || regionName,
        timeZone: matches[0].timeZone || 'UTC',
        center: [matches[0].longitude, matches[0].latitude],
      })
    }
  } else {
    // Scan planned/active trips for upcoming day destinations
    try {
      const trips = await payload.find({
        collection: 'trips',
        where: {
          status: { in: ['planned', 'active'] },
        },
        limit: 50,
        pagination: false,
        overrideAccess: true,
      })

      const seen = new Set<string>()
      for (const trip of trips.docs as any[]) {
        const days = Array.isArray(trip.body?.days) ? trip.body.days : []
        for (const d of days) {
          if (d.date >= today && d.date <= windowEnd && d.city && Array.isArray(d.center)) {
            const key = `${d.city.toLowerCase()}:${(d.region || '').toLowerCase()}`
            if (!seen.has(key)) {
              seen.add(key)
              targets.push({
                city: d.city,
                region: d.region || '',
                timeZone: d.timeZone || 'UTC',
                center: d.center,
              })
              if (targets.length >= maxCities) break
            }
          }
        }
        if (targets.length >= maxCities) break
      }
    } catch (err) {
      payload.logger.error({ msg: 'Failed to inspect trips for event ingestion targets', err })
    }
  }

  let totalIngested = 0
  const processedCities: string[] = []

  const weekNumber = Math.floor(Date.now() / (7 * 86400 * 1000))
  const autoPublish = process.env.WANDERWHEEL_EVENTS_AUTO_PUBLISH === 'true'

  for (const target of targets) {
    const cityKey = `${target.city.toLowerCase()}-${target.region.toLowerCase()}`
    const cacheKey = `events-ingest:${cityKey}:w${weekNumber}`

    const alreadyRun = await getCached<boolean>(payload, cacheKey)
    if (alreadyRun) continue

    processedCities.push(target.city)

    try {
      const prompt = [
        `Find 3 to 5 real upcoming public festivals, events, concerts, farmer markets, fairs, or sporting events in ${target.city}, ${target.region} between ${today} and ${windowEnd}.`,
        'For each event, return:',
        '- "title": concise name of the event',
        '- "summary": 1-2 sentence description',
        '- "startsAt": ISO 8601 start date and time',
        '- "endsAt": ISO 8601 end date and time',
        '- "venueOrAddress": venue name or street address',
        '- "sourceUrl": link to official event page or ticketing',
        '- "attribution": name of the event organizer or publisher',
        'Output strictly valid JSON with an "events" array.',
      ].join('\n')

      const result = await generateStructuredJson({
        system:
          'You are a local community events researcher. Provide accurate, real-world events. Return valid JSON adhering to the specified schema.',
        prompt,
        zodSchema: geminiEventsResponseSchema,
        useSearchGrounding: true,
      })

      for (const ev of result.events) {
        let startTime = Date.parse(ev.startsAt)
        let endTime = Date.parse(ev.endsAt)

        if (Number.isNaN(startTime)) startTime = Date.now() + 86400 * 1000
        if (Number.isNaN(endTime) || endTime <= startTime) {
          endTime = startTime + 3 * 3600 * 1000 // default 3 hour duration
        }

        const validStartsAt = new Date(startTime).toISOString()
        const validEndsAt = new Date(endTime).toISOString()

        let eventPoint = target.center
        if (ev.venueOrAddress?.trim()) {
          const venueMatches = await searchPlaces(
            `${ev.venueOrAddress}, ${target.city}, ${target.region}`,
          ).catch(() => [])
          if (venueMatches[0] && point.safeParse([venueMatches[0].longitude, venueMatches[0].latitude]).success) {
            eventPoint = [venueMatches[0].longitude, venueMatches[0].latitude]
          }
        }

        const normalizedTitle = ev.title.trim().toLowerCase().slice(0, 60)
        const dateKey = validStartsAt.slice(0, 10)
        const hash = createHash('sha256')
          .update(`${normalizedTitle}:${dateKey}:${cityKey}`)
          .digest('hex')
          .slice(0, 16)
        const externalId = `gemini-event-${hash}`

        // Check if event already exists
        const existing = await payload.find({
          collection: 'discoveries',
          where: { externalId: { equals: externalId } },
          limit: 1,
          pagination: false,
          overrideAccess: true,
        })

        if (!existing.docs.length) {
          await payload.create({
            collection: 'discoveries',
            data: {
              title: ev.title.trim().slice(0, 100),
              kind: 'event',
              summary: ev.summary?.trim() || undefined,
              point: eventPoint,
              timeZone: zone.safeParse(target.timeZone).success ? target.timeZone : 'UTC',
              startsAt: validStartsAt,
              endsAt: validEndsAt,
              sourceUrl: ev.sourceUrl?.trim() || undefined,
              attribution: ev.attribution?.trim() || 'Gemini Search',
              externalId,
              _status: autoPublish ? 'published' : 'draft',
            },
            overrideAccess: true,
          })
          totalIngested++
        }
      }

      await setCached(payload, cacheKey, 'gemini', true, 86400 * 7)
    } catch (err) {
      payload.logger.error({
        msg: `Failed to ingest events for ${target.city}, ${target.region}`,
        err,
      })
    }
  }

  return {
    ingestedCount: totalIngested,
    citiesProcessed: processedCities,
  }
}

export const ingestWanderwheelEventsTask: TaskConfig<{
  input: IngestEventsInput
  output: IngestEventsOutput
}> = {
  slug: 'ingestWanderwheelEvents',
  label: 'Ingest Wanderwheel Events',
  inputSchema: [
    { name: 'city', type: 'text' },
    { name: 'region', type: 'text' },
    { name: 'windowDays', type: 'number' },
    { name: 'maxCities', type: 'number' },
  ],
  handler: async ({ input, req }) => {
    const payload = req.payload
    const result = await runEventsIngestion(payload, input)
    return { output: result }
  },
}
