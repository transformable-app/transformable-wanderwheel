import type { BasePayload, TaskConfig } from 'payload'
import { getCached, setCached } from '@/lib/wanderwheel/cache'
import { haversineM } from '@/lib/wanderwheel/fuel'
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
  if (['asphalt', 'paved', 'concrete', 'paving_stones'].some((s) => surface.includes(s))) {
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

function inferDifficulty(distanceM: number, tags: Record<string, string>): 'easy' | 'moderate' | 'hard' {
  const sac = tags['sac_scale'] || ''
  const mtb = tags['mtb:scale'] || ''
  if (sac.includes('demanding') || sac.includes('alpine') || mtb.includes('2') || mtb.includes('3')) {
    return 'hard'
  }
  if (distanceM > 35_000) return 'hard'
  if (distanceM > 12_000) return 'moderate'
  return 'easy'
}

type TrailTag = 'scenic' | 'riverfront' | 'family' | 'loop' | 'shaded' | 'climbing' | 'bike' | 'hike'

function inferTrailTags(tags: Record<string, string>): TrailTag[] {
  const result = new Set<TrailTag>()
  const route = (tags.route || '').toLowerCase()
  if (route.includes('bicycle') || route.includes('mtb')) result.add('bike')
  if (route.includes('hiking') || route.includes('foot')) result.add('hike')
  if (tags.scenic === 'yes') result.add('scenic')
  if (tags.family === 'yes' || tags.wheelchair === 'yes') result.add('family')
  if (tags.roundtrip === 'yes' || tags.type === 'circuit') result.add('loop')
  return Array.from(result)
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

  const cacheKey = `osm:trails:${center[0].toFixed(2)},${center[1].toFixed(2)}:r${radiusKm}`
  const cached = await getCached<boolean>(payload, cacheKey)
  if (cached) {
    return { ingestedCount: 0, foundCount: 0 }
  }

  const query = `[out:json][timeout:25];(relation["route"~"bicycle|mtb|hiking"](around:${radiusM},${center[1]},${center[0]}););out tags bb;`
  const overpassUrl = `https://overpass-api.de/api/interpreter?data=${encodeURIComponent(query)}`

  let data: any
  try {
    const res = await fetch(overpassUrl, {
      headers: {
        'User-Agent': 'TransformableWanderwheel/1.0 (trail-sync)',
      },
      signal: AbortSignal.timeout(30_000),
    })
    if (!res.ok) {
      payload.logger.warn({ msg: `Overpass API returned status ${res.status}` })
      return { ingestedCount: 0, foundCount: 0 }
    }
    data = await res.json()
  } catch (err) {
    payload.logger.warn({ msg: 'Failed to fetch trails from Overpass API', err })
    return { ingestedCount: 0, foundCount: 0 }
  }

  const elements: any[] = Array.isArray(data?.elements) ? data.elements : []
  let ingestedCount = 0

  for (const rel of elements.slice(0, maxTrails)) {
    const tags = rel.tags || {}
    const name = tags.name || tags['name:en'] || tags.ref
    if (!name || typeof name !== 'string') continue

    const bounds = rel.bounds
    if (!bounds || typeof bounds.minlat !== 'number' || typeof bounds.minlon !== 'number') {
      continue
    }

    const trailPoint: [number, number] = [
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
    const externalId = `osm-rel-${rel.id}`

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
          title: name.trim().slice(0, 100),
          kind: 'trail',
          summary: tags.description || tags.note || `A ${difficulty} ${surface} trail.`,
          point: trailPoint,
          timeZone,
          distanceM,
          difficulty,
          surface,
          trailTags,
          sourceUrl: `https://www.openstreetmap.org/relation/${rel.id}`,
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
