import type { BasePayload } from 'payload'
import { z } from 'zod'
import { getCached, setCached } from './cache'
import { haversineM } from './fuel'
import { generateStructuredJson, hasGeminiApiKey } from './gemini'
import { fetchDayWeather, isWetBucket, type DayWeather } from './weather'

export type BriefingBackup = {
  discoveryId?: string
  name: string
  kind: string
  reason?: string
}

export type DayBriefing = {
  dayId: string
  date: string
  city: string
  region: string
  weather: DayWeather | null
  headline: string
  summary: string
  backups: BriefingBackup[]
  aiGenerated: boolean
}

type BriefingDay = {
  id: string
  date: string
  city: string
  region: string
  timeZone: string
  center: [number, number]
}

const geminiBriefingSchema = z.strictObject({
  headline: z.string().trim().min(1).max(90),
  summary: z.string().trim().min(1).max(600),
  backups: z
    .array(
      z.strictObject({
        id: z.string(),
        reason: z.string().trim().max(140),
      }),
    )
    .max(3),
})

type Candidate = {
  discoveryId: string
  name: string
  kind: string
  indoor: boolean
  distanceFromCenterM: number
}

async function collectCandidates({
  center,
  wet,
  payload,
}: {
  center: [number, number]
  wet: boolean
  payload: BasePayload
}): Promise<Candidate[]> {
  const { docs } = await payload.find({
    collection: 'discoveries',
    where: {
      _status: { equals: 'published' },
      point: { near: [...center, 25_000, 0].join(',') },
    },
    limit: 40,
    pagination: false,
    overrideAccess: true,
  })

  const candidates: Candidate[] = []
  for (const doc of docs as any[]) {
    if (!Array.isArray(doc.point) || doc.point.length !== 2) continue
    const distanceFromCenterM = Math.round(haversineM(center, doc.point))
    if (distanceFromCenterM > 30_000) continue
    candidates.push({
      discoveryId: String(doc.id),
      name: String(doc.title || 'Point of interest').slice(0, 100),
      kind: String(doc.kind || 'stop'),
      indoor: doc.indoor === true,
      distanceFromCenterM,
    })
  }

  // Wet days prioritize indoor picks; dry days favor whatever is closest.
  candidates.sort((a, b) => {
    if (wet && a.indoor !== b.indoor) return a.indoor ? -1 : 1
    return a.distanceFromCenterM - b.distanceFromCenterM
  })
  return candidates.slice(0, 12)
}

function deterministicBriefing(day: BriefingDay, weather: DayWeather | null, candidates: Candidate[]): Omit<DayBriefing, 'dayId' | 'date' | 'city' | 'region' | 'weather'> {
  const wet = isWetBucket(weather?.bucket)
  const backups: BriefingBackup[] = (wet ? candidates.filter((c) => c.indoor) : candidates)
    .slice(0, 3)
    .map((c) => ({
      discoveryId: c.discoveryId,
      name: c.name,
      kind: c.kind,
      reason: wet ? 'Indoor option if the weather turns.' : 'Convenient stop near today’s route.',
    }))

  const headline = weather
    ? `${day.city}: ${weather.description}`
    : `Plan for ${day.city}, ${day.region}`

  const facts: string[] = []
  if (weather?.tempMaxC !== undefined && weather.tempMinC !== undefined) {
    facts.push(`lows near ${weather.tempMinC}°C and highs near ${weather.tempMaxC}°C`)
  }
  if (weather?.precipProbabilityPct !== undefined) {
    facts.push(`${weather.precipProbabilityPct}% chance of precipitation`)
  }
  if (weather?.windMaxKmh !== undefined) {
    facts.push(`gusts up to ${weather.windMaxKmh} km/h`)
  }

  const summary = [
    weather
      ? `Expect ${weather.description.toLowerCase()} in ${day.city} today${facts.length ? ` with ${facts.join(', ')}` : ''}.`
      : `No forecast is available for ${day.city} right now, so pack flexible layers.`,
    backups.length
      ? wet
        ? `If conditions worsen, ${backups.map((b) => b.name).join(' or ')} make solid indoor backups.`
        : `${backups.map((b) => b.name).join(', ')} are worth a detour today.`
      : '',
  ]
    .filter(Boolean)
    .join(' ')

  return { headline, summary, backups, aiGenerated: false }
}

export async function buildDayBriefing({
  day,
  payload,
  signal,
}: {
  day: BriefingDay
  payload: BasePayload
  signal?: AbortSignal
}): Promise<DayBriefing> {
  const center = day.center
  let weather: DayWeather | null = null
  try {
    weather = await fetchDayWeather({
      center,
      date: day.date,
      timeZone: day.timeZone,
      payload,
      signal,
    })
  } catch {
    weather = null
  }

  const wet = isWetBucket(weather?.bucket)
  let candidates: Candidate[] = []
  try {
    candidates = await collectCandidates({ center, wet, payload })
  } catch {
    candidates = []
  }

  // Cache only the AI copy, keyed by location + date + weather bucket so two trips through the
  // same town on the same forecast share one Gemini call. Weather itself is always attached fresh.
  const bucketKey = weather?.bucket ?? 'unknown'
  const cacheKey = `briefing:${center[0].toFixed(2)},${center[1].toFixed(2)}:${day.date}:${bucketKey}`

  const cached = await getCached<{ headline: string; summary: string; backups: BriefingBackup[] }>(
    payload,
    cacheKey,
  )
  if (cached) {
    return { dayId: day.id, date: day.date, city: day.city, region: day.region, weather, ...cached, aiGenerated: true }
  }

  if (hasGeminiApiKey()) {
    try {
      const prompt = [
        `Write a short daily briefing for road-trippers spending ${day.date} in ${day.city}, ${day.region}.`,
        weather
          ? `Forecast: ${weather.description}${weather.tempMaxC !== undefined ? `, high near ${weather.tempMaxC}°C` : ''}${weather.tempMinC !== undefined ? `, low near ${weather.tempMinC}°C` : ''}${weather.precipProbabilityPct !== undefined ? `, ${weather.precipProbabilityPct}% precipitation chance` : ''}.`
          : 'Forecast: unavailable.',
        wet ? 'Conditions look wet, so prioritize indoor backup picks.' : '',
        candidates.length
          ? `Known nearby places (use these exact ids for backups):\n${JSON.stringify(
              candidates.map((c) => ({
                id: c.discoveryId,
                name: c.name,
                kind: c.kind,
                indoor: c.indoor,
                distanceFromCenterM: c.distanceFromCenterM,
              })),
            )}`
          : 'No catalog places are known nearby; suggest generic advice instead and return an empty backups array.',
        'Return JSON with "headline" (max 90 chars), "summary" (2-3 practical sentences mentioning the weather), and "backups" (up to 3 picks, each {"id": "<candidate id>", "reason": "<max 140 chars>"}).',
      ]
        .filter(Boolean)
        .join('\n')

      const ai = await generateStructuredJson({
        system:
          'You are a concise travel briefer for road trips and van life. Give practical, weather-aware advice. Never invent places that are not in the provided list. Return strictly valid JSON.',
        prompt,
        zodSchema: geminiBriefingSchema,
        maxOutputTokens: 700,
        signal,
      })

      // Drop hallucinated ids; keep candidate order and canonical names.
      const byId = new Map(candidates.map((c) => [c.discoveryId, c]))
      const backups: BriefingBackup[] = []
      for (const pick of ai.backups) {
        const match = byId.get(pick.id)
        if (!match || backups.some((b) => b.discoveryId === match.discoveryId)) continue
        backups.push({
          discoveryId: match.discoveryId,
          name: match.name,
          kind: match.kind,
          reason: pick.reason,
        })
      }

      const result = { headline: ai.headline, summary: ai.summary, backups }
      await setCached(payload, cacheKey, 'gemini', result, 86400 / 4) // 6 hours
      return { dayId: day.id, date: day.date, city: day.city, region: day.region, weather, ...result, aiGenerated: true }
    } catch {
      // Fall through to the deterministic briefing below.
    }
  }

  return {
    dayId: day.id,
    date: day.date,
    city: day.city,
    region: day.region,
    weather,
    ...deterministicBriefing(day, weather, candidates),
  }
}