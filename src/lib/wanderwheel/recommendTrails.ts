import { createHash } from 'node:crypto'
import type { BasePayload, Where } from 'payload'
import { z } from 'zod'
import { getCached, setCached } from './cache'
import { haversineM } from './fuel'
import { generateStructuredJson, hasGeminiApiKey } from './gemini'

export const trailRecommendInput = z.strictObject({
  dayId: z.string().optional(),
  difficulty: z.enum(['easy', 'moderate', 'hard', 'any']).default('any'),
  minDistanceM: z.number().int().min(1).optional(),
  maxDistanceM: z.number().int().min(1).optional(),
  maxGainM: z.number().int().min(0).optional(),
  surfaces: z.array(z.enum(['paved', 'gravel', 'dirt', 'mixed'])).optional(),
  vibe: z.string().trim().max(120).optional(),
  limit: z.number().int().min(1).max(10).default(5),
})

export type TrailRecommendInput = z.infer<typeof trailRecommendInput>

export type RecommendedTrail = {
  id: string
  name: string
  difficulty?: 'easy' | 'moderate' | 'hard'
  distanceM?: number
  gainM?: number
  surface?: 'paved' | 'gravel' | 'dirt' | 'mixed'
  trailTags?: string[]
  point: [number, number]
  summary?: string
  distanceFromCenterM: number
  matchReason?: string
}

export type RecommendTrailsResult = {
  dayId: string
  center: [number, number]
  trails: RecommendedTrail[]
}

const geminiPicksSchema = z.strictObject({
  picks: z.array(
    z.strictObject({
      id: z.string(),
      matchReason: z.string().trim().max(200),
    }),
  ),
})

export async function recommendTrails({
  trip,
  input,
  payload,
  signal,
}: {
  trip: any
  input: TrailRecommendInput
  payload: BasePayload
  signal?: AbortSignal
}): Promise<RecommendTrailsResult> {
  const parsed = trailRecommendInput.parse(input)
  const days = trip?.body?.days || []
  const day =
    (parsed.dayId && days.find((d: any) => d.id === parsed.dayId)) ||
    days.find((d: any) => d.id === trip?.body?.currentDayId) ||
    days[0]

  if (!day) {
    return { dayId: parsed.dayId || '', center: [0, 0], trails: [] }
  }

  const center: [number, number] = day.center
  const maxItems = Math.min(10, Math.max(1, parsed.limit))

  // 1. Fetch candidate trails from discoveries
  const where: Where = {
    _status: { equals: 'published' },
    kind: { equals: 'trail' },
    point: { near: [...center, 60_000, 0].join(',') },
  }

  if (parsed.difficulty !== 'any') {
    where.difficulty = { equals: parsed.difficulty }
  }

  const candidatesDoc = await payload.find({
    collection: 'discoveries',
    where,
    limit: 50,
    pagination: false,
    overrideAccess: true,
  })

  const filteredCandidates: RecommendedTrail[] = []
  for (const doc of candidatesDoc.docs as any[]) {
    if (!Array.isArray(doc.point) || doc.point.length !== 2) continue
    const distFromCenter = Math.round(haversineM(center, doc.point as [number, number]))
    if (distFromCenter > 60_000) continue // max 60 km from day center

    if (
      parsed.minDistanceM &&
      (typeof doc.distanceM !== 'number' || doc.distanceM < parsed.minDistanceM)
    )
      continue
    if (
      parsed.maxDistanceM &&
      (typeof doc.distanceM !== 'number' || doc.distanceM > parsed.maxDistanceM)
    )
      continue
    if (parsed.maxGainM !== undefined && (typeof doc.gainM !== 'number' || doc.gainM > parsed.maxGainM))
      continue
    if (parsed.surfaces?.length && (!doc.surface || !parsed.surfaces.includes(doc.surface))) continue

    filteredCandidates.push({
      id: String(doc.id),
      name: doc.title,
      difficulty: doc.difficulty || undefined,
      distanceM: doc.distanceM || undefined,
      gainM: doc.gainM || undefined,
      surface: doc.surface || undefined,
      trailTags: doc.trailTags || undefined,
      point: doc.point,
      summary: doc.summary || undefined,
      distanceFromCenterM: distFromCenter,
    })
  }

  if (!filteredCandidates.length) {
    return { dayId: day.id, center, trails: [] }
  }

  // If candidate count is small or Gemini is not available, sort by distance and return
  if (filteredCandidates.length <= maxItems || !hasGeminiApiKey()) {
    filteredCandidates.sort((a, b) => a.distanceFromCenterM - b.distanceFromCenterM)
    return {
      dayId: day.id,
      center,
      trails: filteredCandidates.slice(0, maxItems).map((t) => ({
        ...t,
        matchReason: 'Matched geographical proximity and difficulty preference.',
      })),
    }
  }

  // 2. Rank candidates using Gemini Flash-Lite
  const prefHash = createHash('sha256')
    .update(
      `${day.id}:${parsed.difficulty}:${parsed.vibe || ''}:${parsed.surfaces?.join(',') || ''}:${filteredCandidates.map((c) => c.id).join(',')}`,
    )
    .digest('hex')
    .slice(0, 16)
  const cacheKey = `trail-recs:${day.id}:${prefHash}`

  const cached = await getCached<RecommendedTrail[]>(payload, cacheKey)
  if (cached) {
    return { dayId: day.id, center, trails: cached }
  }

  try {
    const candidateSummary = filteredCandidates.slice(0, 15).map((c) => ({
      id: c.id,
      name: c.name,
      difficulty: c.difficulty,
      distanceMiles: c.distanceM ? (c.distanceM / 1609.34).toFixed(1) : undefined,
      surface: c.surface,
      tags: c.trailTags,
      summary: c.summary,
    }))

    const prompt = [
      `User trail preference vibe: "${parsed.vibe || 'scenic and enjoyable trail'}".`,
      `Difficulty: ${parsed.difficulty}.`,
      `Select the top ${maxItems} best matching trails from this candidate list:`,
      JSON.stringify(candidateSummary, null, 2),
      `Return JSON with "picks", an array of objects each having "id" and "matchReason" (1 clear sentence explaining why it fits the vibe).`,
    ].join('\n')

    const aiPicks = await generateStructuredJson({
      system:
        'You are an outdoor recreation guide matching trails to rider/hiker preferences. Return strictly valid JSON.',
      prompt,
      zodSchema: geminiPicksSchema,
      maxOutputTokens: 512,
      signal,
    })

    const candidateMap = new Map(filteredCandidates.map((c) => [c.id, c]))
    const rankedTrails: RecommendedTrail[] = []

    for (const pick of aiPicks.picks) {
      const match = candidateMap.get(pick.id)
      if (match) {
        rankedTrails.push({
          ...match,
          matchReason: pick.matchReason,
        })
        candidateMap.delete(pick.id)
      }
    }

    // Fill remaining if needed
    for (const remaining of candidateMap.values()) {
      if (rankedTrails.length >= maxItems) break
      rankedTrails.push({
        ...remaining,
        matchReason: 'Recommended alternative nearby trail.',
      })
    }

    await setCached(payload, cacheKey, 'gemini', rankedTrails, 86400 / 4) // 6 hours

    return {
      dayId: day.id,
      center,
      trails: rankedTrails.slice(0, maxItems),
    }
  } catch {
    // If AI ranking fails, fall back to distance sorting
    filteredCandidates.sort((a, b) => a.distanceFromCenterM - b.distanceFromCenterM)
    return {
      dayId: day.id,
      center,
      trails: filteredCandidates.slice(0, maxItems).map((t) => ({
        ...t,
        matchReason: 'Matched geographical proximity.',
      })),
    }
  }
}
