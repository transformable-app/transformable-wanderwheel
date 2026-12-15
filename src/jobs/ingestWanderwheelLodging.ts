import type { BasePayload, TaskConfig } from 'payload'
import { getCached, setCached } from '@/lib/wanderwheel/cache'
import { queryOverpass } from '@/lib/wanderwheel/overpass'
import { point, zone } from '@/lib/wanderwheel/schema'

export type IngestLodgingInput = {
  center: [number, number]
  radiusKm?: number
  timeZone?: string
  maxItems?: number
}

export type IngestLodgingOutput = {
  ingestedCount: number
  foundCount: number
}

type LodgingCandidate = {
  title: string
  summary: string
  point: [number, number]
  externalId: string
  sourceUrl?: string
  attribution: string
}

const CAMP_SUMMARY = 'Campground or RV parking for van-life and overland travel.'
const LODGING_SUMMARY = 'Lodging for overnight stays along the route.'

function lodgingSummary(types: string[]): string {
  return types.some((t) => ['hotel', 'motel', 'lodging', 'guest_house', 'inn'].includes(t)) &&
    !types.some((t) => ['campground', 'rv_park', 'caravan_site', 'camp_site'].includes(t))
    ? LODGING_SUMMARY
    : CAMP_SUMMARY
}

export async function runLodgingIngestion(
  payload: BasePayload,
  input: IngestLodgingInput,
): Promise<IngestLodgingOutput> {
  const center = input.center
  const radiusKm = Math.min(50, Math.max(5, input.radiusKm || 25))
  const radiusM = radiusKm * 1000
  const maxItems = Math.min(30, Math.max(1, input.maxItems || 12))
  const timeZone = zone.safeParse(input.timeZone).success ? input.timeZone! : 'UTC'

  // One Overpass pass per ~1 km grid cell per month; campgrounds change slowly.
  const cacheKey = `osm:lodging-v2:${center[0].toFixed(2)},${center[1].toFixed(2)}:r${radiusKm}`
  const cached = await getCached<boolean>(payload, cacheKey)
  if (cached) {
    return { ingestedCount: 0, foundCount: 0 }
  }

  const around = `(around:${radiusM},${center[1]},${center[0]})`
  const query = [
    '[out:json][timeout:25];',
    '(',
    `nwr["tourism"~"^(camp_site|caravan_site|hotel|motel)$"]${around};`,
    ');',
    'out center 80;',
  ].join('\n')

  let elements: any[] = []
  try {
    elements = await queryOverpass(query)
  } catch (err) {
    payload.logger.warn({ msg: 'Failed to fetch lodging from Overpass API', err })
    return { ingestedCount: 0, foundCount: 0 }
  }

  const candidates: LodgingCandidate[] = []
  for (const el of elements) {
    const tags = el.tags || {}
    const name = typeof tags.name === 'string' && tags.name.trim() ? tags.name.trim() : ''
    if (!name || ['private', 'no'].includes(tags.access)) continue
    // Nodes carry coordinates directly; ways/relations expose an Overpass `center`.
    const lat = el.type === 'node' ? el.lat : el.center?.lat
    const lng = el.type === 'node' ? el.lon : el.center?.lon
    if (typeof lat !== 'number' || typeof lng !== 'number') continue
    const candidatePoint: [number, number] = [Number(lng.toFixed(5)), Number(lat.toFixed(5))]
    if (!point.safeParse(candidatePoint).success) continue
    candidates.push({
      title: name.slice(0, 100),
      summary: lodgingSummary([tags.tourism]) + ' (OpenStreetMap)',
      point: candidatePoint,
      externalId: `osm-${el.type}-${el.id}`,
      sourceUrl: `https://www.openstreetmap.org/${el.type}/${el.id}`,
      attribution: 'OpenStreetMap contributors',
    })
  }

  let ingestedCount = 0
  for (const candidate of candidates) {
    if (ingestedCount >= maxItems) break
    const existing = await payload.find({
      collection: 'discoveries',
      where: { externalId: { equals: candidate.externalId } },
      limit: 1,
      pagination: false,
      overrideAccess: true,
    })
    if (existing.docs.length) continue

    try {
      await payload.create({
        collection: 'discoveries',
        data: {
          title: candidate.title,
          kind: 'camp',
          summary: candidate.summary,
          point: candidate.point,
          timeZone,
          sourceUrl: candidate.sourceUrl,
          attribution: candidate.attribution,
          externalId: candidate.externalId,
          _status: 'published',
        },
        overrideAccess: true,
      })
      ingestedCount++
    } catch (err) {
      payload.logger.warn({ msg: `Lodging ingestion failed for ${candidate.title}`, err })
    }
  }

  await setCached(payload, cacheKey, 'osm', true, 86400 * 30)

  return {
    ingestedCount,
    foundCount: elements.length,
  }
}

export const ingestWanderwheelLodgingTask: TaskConfig<{
  input: IngestLodgingInput
  output: IngestLodgingOutput
}> = {
  slug: 'ingestWanderwheelLodging',
  label: 'Ingest Wanderwheel Camps and Lodging from OSM/Places',
  inputSchema: [
    { name: 'center', type: 'point', required: true },
    { name: 'radiusKm', type: 'number' },
    { name: 'timeZone', type: 'text' },
    { name: 'maxItems', type: 'number' },
  ],
  handler: async ({ input, req }) => {
    const payload = req.payload
    const result = await runLodgingIngestion(payload, input)
    return { output: result }
  },
}
