import type { BasePayload, TaskConfig } from 'payload'
import { getCached, setCached } from '@/lib/wanderwheel/cache'
import { queryOverpass } from '@/lib/wanderwheel/overpass'
import { point, zone } from '@/lib/wanderwheel/schema'

export type IngestUtilitiesInput = {
  center: [number, number]
  radiusKm?: number
  timeZone?: string
  maxItems?: number
}

export type IngestUtilitiesOutput = {
  ingestedCount: number
  foundCount: number
}

type UtilityTag = 'restArea' | 'drinkingWater' | 'dumpStation'

const TAG_LABELS: Record<UtilityTag, string> = {
  restArea: 'Rest area',
  drinkingWater: 'Drinking water',
  dumpStation: 'Dump station',
}

function utilityTagsFor(tags: Record<string, string>): UtilityTag[] {
  const result = new Set<UtilityTag>()
  if (tags.highway === 'rest_area') result.add('restArea')
  if (tags.amenity === 'drinking_water' || tags.emergency === 'drinking_water') {
    result.add('drinkingWater')
  }
  if (tags.amenity === 'sanitary_dump_station' || tags.amenity === 'waste_disposal') {
    result.add('dumpStation')
  }
  return Array.from(result)
}

export async function runUtilitiesIngestion(
  payload: BasePayload,
  input: IngestUtilitiesInput,
): Promise<IngestUtilitiesOutput> {
  const center = input.center
  const radiusKm = Math.min(50, Math.max(5, input.radiusKm || 25))
  const radiusM = radiusKm * 1000
  const maxItems = Math.min(50, Math.max(1, input.maxItems || 20))
  const timeZone = zone.safeParse(input.timeZone).success ? input.timeZone! : 'UTC'

  // One Overpass pass per ~1 km grid cell per month; van-life utilities change slowly.
  const cacheKey = `osm:utilities-v3:${center[0].toFixed(2)},${center[1].toFixed(2)}:r${radiusKm}`
  const cached = await getCached<boolean>(payload, cacheKey)
  if (cached) {
    return { ingestedCount: 0, foundCount: 0 }
  }

  const around = `(around:${radiusM},${center[1]},${center[0]})`
  const query = [
    '[out:json][timeout:25];',
    `nwr["tourism"~"^(viewpoint|attraction)$"]["name"]${around};out center 6;`,
    `nwr["amenity"="fuel"]["access"!~"^(private|no)$"]${around};out center 12;`,
    '(',
    `nwr["highway"="rest_area"]${around};`,
    `nwr["amenity"~"^(drinking_water|sanitary_dump_station|waste_disposal)$"]${around};`,
    `nwr["emergency"="drinking_water"]${around};`,
    ');',
    'out center 100;',
  ].join('\n')
  let elements: any[]
  try {
    elements = await queryOverpass(query)
  } catch (err) {
    payload.logger.warn({ msg: 'Failed to fetch utilities from Overpass API', err })
    return { ingestedCount: 0, foundCount: 0 }
  }
  // The same element can match several selectors; dedupe by OSM id.
  const seen = new Set<string>()
  let ingestedCount = 0

  for (const el of elements) {
    const key = `${el.type}-${el.id}`
    if (seen.has(key)) continue
    seen.add(key)

    const tags = el.tags || {}
    const utilityTags = utilityTagsFor(tags)
    const gas = tags.amenity === 'fuel'
    const scenic =
      ['viewpoint', 'attraction'].includes(tags.tourism) &&
      tags.name &&
      !['private', 'no'].includes(tags.access)
    if (!gas && !scenic && !utilityTags.length) continue

    // Nodes carry coordinates directly; ways/relations expose an Overpass `center`.
    const lat = el.type === 'node' ? el.lat : el.center?.lat
    const lng = el.type === 'node' ? el.lon : el.center?.lon
    if (typeof lat !== 'number' || typeof lng !== 'number') continue

    const utilityPoint: [number, number] = [Number(lng.toFixed(5)), Number(lat.toFixed(5))]
    if (!point.safeParse(utilityPoint).success) continue

    const name =
      (typeof tags.name === 'string' && tags.name.trim()) ||
      (gas
        ? tags.brand || tags.operator || 'Gas station'
        : utilityTags.map((tag) => TAG_LABELS[tag]).join(' · '))
    const externalId = `osm-${el.type}-${el.id}`

    const existing = await payload.find({
      collection: 'discoveries',
      where: { externalId: { equals: externalId } },
      limit: 1,
      pagination: false,
      overrideAccess: true,
    })

    if (existing.docs.length) continue

    await payload.create({
      collection: 'discoveries',
      data: {
        title: (gas ? 'Gas · ' + name : name).slice(0, 100),
        kind: gas || scenic ? 'stop' : 'utility',
        summary: scenic
          ? 'Scenic stop (OpenStreetMap).'
          : gas
            ? 'Gas station (OpenStreetMap).'
            : `${utilityTags.map((tag) => TAG_LABELS[tag]).join(', ')} for van-life and overland travel (OpenStreetMap).`,
        point: utilityPoint,
        timeZone,
        utilityTags,
        sourceUrl: `https://www.openstreetmap.org/${el.type}/${el.id}`,
        attribution: 'OpenStreetMap contributors',
        externalId,
        _status: 'published',
      },
      overrideAccess: true,
    })
    ingestedCount++

    if (ingestedCount >= maxItems) break
  }

  await setCached(payload, cacheKey, 'osm', true, 86400 * 30)

  return {
    ingestedCount,
    foundCount: elements.length,
  }
}

export const ingestWanderwheelUtilitiesTask: TaskConfig<{
  input: IngestUtilitiesInput
  output: IngestUtilitiesOutput
}> = {
  slug: 'ingestWanderwheelUtilities',
  label: 'Ingest Wanderwheel Van-Life Utilities from OSM',
  inputSchema: [
    { name: 'center', type: 'point', required: true },
    { name: 'radiusKm', type: 'number' },
    { name: 'timeZone', type: 'text' },
    { name: 'maxItems', type: 'number' },
  ],
  handler: async ({ input, req }) => {
    const payload = req.payload
    const result = await runUtilitiesIngestion(payload, input)
    return { output: result }
  },
}
