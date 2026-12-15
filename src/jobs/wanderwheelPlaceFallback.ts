import type { BasePayload } from 'payload'
import { haversineM } from '@/lib/wanderwheel/fuel'
import { hasPlacesApiKey, searchBikeTrails, searchPlacesNearby } from '@/lib/wanderwheel/places'
import type { RefinedDay } from '@/lib/wanderwheel/routeDays'

// Match the planner's radii. Check the catalog itself since a successful
// ingestion marker can survive a manual deletion of the corresponding rows.
export async function supplementPlaces(payload: BasePayload, day: RefinedDay) {
  const added = { stop: 0, gas: 0, camp: 0, trail: 0 }
  if (!hasPlacesApiKey()) return added
  const { center, timeZone } = day
  const { docs } = await payload.find({
    collection: 'discoveries',
    overrideAccess: true,
    depth: 0,
    pagination: false,
    where: { _status: { equals: 'published' }, point: { near: [...center, 50000, 0].join(',') } },
  })
  const near = docs.filter((d) => haversineM(center, d.point) <= 25000)
  const types = {
    stop: ['national_park', 'tourist_attraction', 'park'],
    gas: ['gas_station'],
    camp: ['campground', 'rv_park', 'hotel', 'motel'],
  }
  const missing = {
    stop: !near.some((d) => d.kind === 'stop' && !d.title.startsWith('Gas · ')),
    gas: !near.some((d) => d.kind === 'stop' && d.title.startsWith('Gas · ')),
    camp: !near.some((d) => d.kind === 'camp'),
    trail: !docs.some(
      (d) =>
        d.kind === 'trail' &&
        /[a-z]{3}/i.test(d.title) &&
        (!d.trailTags?.includes('hike') || d.trailTags.includes('bike')),
    ),
  }
  const signal = AbortSignal.timeout(9000)
  await Promise.all(
    (Object.keys(missing) as (keyof typeof missing)[]).map(async (kind) => {
      if (!missing[kind]) return
      try {
        const places =
          kind === 'trail'
            ? await searchBikeTrails(center, signal)
            : await searchPlacesNearby({
                center,
                radiusM: 25000,
                includedTypes: types[kind],
                payload,
                maxResultCount: 4,
                signal,
              })
        for (const place of places
          .filter((p) => haversineM(center, p.point) <= (kind === 'trail' ? 50000 : 25000))
          .slice(0, 4)) {
          if (place.name === 'Point of Interest') continue
          const externalId = 'google-' + kind + '-' + place.placeId
          const existing = await payload.find({
            collection: 'discoveries',
            overrideAccess: true,
            depth: 0,
            limit: 1,
            where: { externalId: { equals: externalId } },
          })
          if (existing.docs.length) continue
          await payload.create({
            collection: 'discoveries',
            overrideAccess: true,
            data: {
              title: ((kind === 'gas' ? 'Gas · ' : '') + place.name).slice(0, 100),
              kind: kind === 'gas' ? 'stop' : kind,
              point: place.point,
              timeZone,
              externalId,
              attribution: 'Google Places',
              sourceUrl:
                'https://www.google.com/maps/search/?api=1&query=' +
                encodeURIComponent(place.name) +
                '&query_place_id=' +
                encodeURIComponent(place.placeId),
              ...(kind === 'trail'
                ? {
                    trailTags: ['bike' as const],
                    summary: 'Check trail access, surface and distance before riding.',
                  }
                : {}),
              // Nearby results may already have spent seven days in the Places cache.
              expiresAt: new Date(Date.now() + 14 * 86400000).toISOString(),
              _status: 'published',
            },
          })
          added[kind]++
        }
      } catch (err) {
        payload.logger.warn({ msg: 'Places discovery failed', kind, err })
      }
    }),
  )
  return added
}
