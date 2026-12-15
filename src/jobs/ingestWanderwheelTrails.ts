import type { BasePayload, TaskConfig } from 'payload'
import { getCached, setCached } from '@/lib/wanderwheel/cache'
import { haversineM } from '@/lib/wanderwheel/fuel'
import { queryOverpass } from '@/lib/wanderwheel/overpass'
import { point, zone } from '@/lib/wanderwheel/schema'

export type IngestTrailsInput = {
  center: [number, number]
  radiusKm?: number
  timeZone?: string
  maxTrails?: number
}

export type IngestTrailsOutput = {
  ingestedCount: number
  foundCount: number
}

function inferSurface(tags: Record<string, string>): 'paved' | 'gravel' | 'dirt' | 'mixed' {
  const surface = (tags.surface || tags['tracktype'] || '').toLowerCase()
  if (['asphalt', 'paved', 'concrete', 'paving_stones'].includes(surface)) {
    return 'paved'
  }
  if (['gravel', 'fine_gravel', 'compacted'].some((s) => surface.includes(s))) {
    return 'gravel'
  }
  if (['dirt', 'earth', 'ground', 'mud', 'sand'].some((s) => surface.includes(s))) {
    return 'dirt'
  }
  return 'mixed'
}

function inferDifficulty(
  distanceM: number,
  tags: Record<string, string>,
): 'easy' | 'moderate' | 'hard' {
  const sac = tags['sac_scale'] || ''
  const mtb = tags['mtb:scale'] || ''
  if (
    sac.includes('demanding') ||
    sac.includes('alpine') ||
    mtb.includes('2') ||
    mtb.includes('3')
  ) {
    return 'hard'
  }
  if (distanceM > 35_000) return 'hard'
  if (distanceM > 12_000) return 'moderate'
  return 'easy'
}

type TrailTag =
  'scenic' | 'riverfront' | 'family' | 'loop' | 'shaded' | 'climbing' | 'bike' | 'hike'

function inferTrailTags(tags: Record<string, string>): TrailTag[] {
  const result = new Set<TrailTag>()
  const route = (tags.route || '').toLowerCase()
  if (
    tags.highway === 'cycleway' ||
    ['yes', 'designated'].includes(tags.bicycle) ||
    route.includes('bicycle') ||
    route.includes('mtb')
  )
    result.add('bike')
  if (route.includes('hiking') || route.includes('foot')) result.add('hike')
  if (tags.scenic === 'yes') result.add('scenic')
  if (tags.family === 'yes' || tags.wheelchair === 'yes') result.add('family')
  if (tags.roundtrip === 'yes' || tags.type === 'circuit') result.add('loop')
  return Array.from(result)
}

// Nearest point on a relation's member ways to `center`, or null when the
// geometry query fails or returns nothing usable. Bounded by `radiusM` so the
// result is always near the day being planned.
async function nearestTrailVertex(
  relId: number,
  center: [number, number],
  radiusM: number,
  signal: AbortSignal,
): Promise<[number, number] | null> {
  const query = `[out:json][timeout:25];rel(${relId})->._t;way(r._t)(around:${radiusM},${center[1]},${center[0]});out geom;`
  try {
    const elements = await queryOverpass(query, signal)
    let best: [number, number] | null = null
    let bestDistance = Infinity
    for (const el of elements) {
      if (el.type !== 'way' || !Array.isArray(el.geometry)) continue
      for (const g of el.geometry) {
        if (typeof g?.lat !== 'number' || typeof g?.lon !== 'number') continue
        const candidate: [number, number] = [Number(g.lon.toFixed(5)), Number(g.lat.toFixed(5))]
        if (!point.safeParse(candidate).success) continue
        const distance = haversineM(center, candidate)
        if (distance <= radiusM && distance < bestDistance) {
          bestDistance = distance
          best = candidate
        }
      }
    }
    return best
  } catch {
    // Fall back to the bbox center; a slightly off point beats no trail.
    return null
  }
}

export async function runTrailsIngestion(
  payload: BasePayload,
  input: IngestTrailsInput,
): Promise<IngestTrailsOutput> {
  const center = input.center
  const radiusKm = Math.min(50, Math.max(5, input.radiusKm || 25))
  const radiusM = radiusKm * 1000
  const maxTrails = Math.min(30, Math.max(1, input.maxTrails || 10))
  const timeZone = zone.safeParse(input.timeZone).success ? input.timeZone! : 'UTC'

  const cacheKey = `osm:trails-v2:${center[0].toFixed(2)},${center[1].toFixed(2)}:r${radiusKm}`
  const cached = await getCached<boolean>(payload, cacheKey)
  if (cached) {
    return { ingestedCount: 0, foundCount: 0 }
  }

  const around = `(around:${radiusM},${center[1]},${center[0]})`
  const query = `[out:json][timeout:25];
    rel["route"~"^(bicycle|mtb)$"]["name"]${around};out tags bb 25;
    (way["highway"="cycleway"]["name"]${around};
     way["highway"~"^(path|track)$"]["bicycle"~"^(yes|designated)$"]["surface"]["name"]${around};);
    out tags bb 80;`

  let elements: any[]
  try {
    elements = await queryOverpass(query)
  } catch (err) {
    payload.logger.warn({ msg: 'Failed to fetch trails from Overpass API', err })
    return { ingestedCount: 0, foundCount: 0 }
  }

  let ingestedCount = 0

  const geometryDeadline = AbortSignal.timeout(8000)
  const names = new Set<string>()
  for (const rel of elements) {
    if (names.size >= maxTrails) break
    if (rel.type !== 'relation' && rel.type !== 'way') continue
    const tags = rel.tags || {}
    // Ref-only routes produce junk titles ("20", "45A"); require a real name.
    const name =
      (typeof tags.name === 'string' && tags.name.trim()) ||
      (typeof tags['name:en'] === 'string' && tags['name:en'].trim()) ||
      ''
    if (
      !name ||
      !/[a-z]{3}/i.test(name) ||
      names.has(name.toLowerCase()) ||
      ['private', 'no'].includes(tags.access) ||
      tags.bicycle === 'no'
    )
      continue

    const bounds = rel.bounds
    if (!bounds || typeof bounds.minlat !== 'number' || typeof bounds.minlon !== 'number') {
      continue
    }

    let trailPoint: [number, number] = [
      Number(((bounds.minlon + bounds.maxlon) / 2).toFixed(5)),
      Number(((bounds.minlat + bounds.maxlat) / 2).toFixed(5)),
    ]
    if (!point.safeParse(trailPoint).success) continue

    // Distance estimation: check distance tag or diagonal of bbox
    let distanceM = 10_000
    if (tags.distance) {
      const parsedNum = Number.parseFloat(String(tags.distance).replace(/[^0-9.]/g, ''))
      if (Number.isFinite(parsedNum) && parsedNum > 0) {
        distanceM = String(tags.distance).toLowerCase().includes('mi')
          ? Math.round(parsedNum * 1609.34)
          : Math.round(parsedNum * 1000)
      }
    } else {
      distanceM = Math.round(
        haversineM([bounds.minlon, bounds.minlat], [bounds.maxlon, bounds.maxlat]) * 1.5,
      )
    }
    distanceM = Math.max(500, Math.min(500_000, distanceM))

    const surface = inferSurface(tags)
    const difficulty = inferDifficulty(distanceM, tags)
    const trailTags = inferTrailTags(tags)
    const externalId = rel.type === 'way' ? `osm-way-trail-${rel.id}` : `osm-rel-${rel.id}`
    names.add(name.toLowerCase())

    const existing = await payload.find({
      collection: 'discoveries',
      where: { externalId: { equals: externalId } },
      limit: 1,
      pagination: false,
      overrideAccess: true,
    })

    const prior = existing.docs[0]
    const far = haversineM(center, trailPoint) > 6000
    if (rel.type === 'relation' && far && (!prior || haversineM(center, prior.point) > radiusM)) {
      const nearest = geometryDeadline.aborted
        ? null
        : await nearestTrailVertex(rel.id, center, radiusM, geometryDeadline)
      if (nearest) {
        trailPoint = nearest
        if (
          prior &&
          prior._status === 'published' &&
          prior.attribution === 'OpenStreetMap contributors' &&
          prior.createdAt === prior.updatedAt
        ) {
          await payload.update({
            collection: 'discoveries',
            id: prior.id,
            data: { point: nearest },
            overrideAccess: true,
          })
        }
      }
    }
    if (!prior && haversineM(center, trailPoint) <= radiusM) {
      await payload.create({
        collection: 'discoveries',
        data: {
          title: name.trim().slice(0, 100),
          kind: 'trail',
          summary: tags.description || tags.note || `A ${difficulty} ${surface} trail.`,
          point: trailPoint,
          timeZone,
          distanceM,
          difficulty,
          surface,
          trailTags,
          sourceUrl: `https://www.openstreetmap.org/${rel.type}/${rel.id}`,
          attribution: 'OpenStreetMap contributors',
          externalId,
          _status: 'published',
        },
        overrideAccess: true,
      })
      ingestedCount++
    }
  }

  await setCached(payload, cacheKey, 'osm', true, 86400 * 30)

  return {
    ingestedCount,
    foundCount: elements.length,
  }
}

export const ingestWanderwheelTrailsTask: TaskConfig<{
  input: IngestTrailsInput
  output: IngestTrailsOutput
}> = {
  slug: 'ingestWanderwheelTrails',
  label: 'Ingest Wanderwheel Trails from OSM',
  inputSchema: [
    { name: 'center', type: 'point', required: true },
    { name: 'radiusKm', type: 'number' },
    { name: 'timeZone', type: 'text' },
    { name: 'maxTrails', type: 'number' },
  ],
  handler: async ({ input, req }) => {
    const payload = req.payload
    const result = await runTrailsIngestion(payload, input)
    return { output: result }
  },
}
