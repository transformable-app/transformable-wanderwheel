import { createHash } from 'node:crypto'
import type { PayloadRequest } from 'payload'
import type { MongooseAdapter } from '@payloadcms/db-mongodb'
import type { z } from 'zod'
import type { Trip } from '@/payload-types'
import { instant } from './localTime'
import { planDay } from './dayPlan'
import { haversineM } from './fuel'
import { planStops } from './planStops'
import { readPlanState } from './planChat'
import { hasPlacesApiKey, searchPlacesNearby } from './places'
import { refineDayCenters, routeDays, type RefinedDay } from './routeDays'
import { details, savedStop } from './schema'
import { suggestStops, type StopSuggestion } from './suggestStops'

type Days = z.infer<typeof details>['days']
type Entry = z.infer<typeof savedStop>
const hash = (value: string) => createHash('sha256').update(value).digest('hex')

// Match the original mobile create keys so reruns can recognize untouched placeholders.
function slotKey(owner: string, trip: string, day: string, entry: Entry) {
  const slot = JSON.stringify([trip, day, entry.name.startsWith('Gas · ') ? 'fuel' : entry.kind])
  return { requestKey: owner + '-plan-' + hash(slot), digest: hash(JSON.stringify([null, slot])) }
}

// Only called after mobile ownership or admin authorization has been checked.
export async function publishTripPlan(
  req: PayloadRequest,
  trip: Trip,
  days: Days,
  mode: 'create' | 'refresh' | 'seed',
) {
  const { payload } = req
  const owner = typeof trip.creator === 'string' ? trip.creator : trip.creator.id
  const opts = { req, overrideAccess: false, depth: 0 } as const
  const scope = { ...opts, where: { trip: { equals: trip.id } }, pagination: false }
  const { docs: stops } = await payload.find({ ...scope, collection: 'stops' })
  const { docs: rides } = await payload.find({ ...scope, collection: 'rides' })
  const chat = readPlanState(trip.planChat)
  const used = new Set<string>()
  const existing = planStops(trip, chat, stops).map((stop) => {
    const overlay = chat.stops.find((p) => p.id === stop.id && p.baseRevision === stop.revision)
    const entry = overlay?.body ?? savedStop.parse(stop.body)
    used.add(entry.discoveryId ?? entry.name)
    return { stop, entry, overlay }
  })
  const alternatives = new Map<string, StopSuggestion[]>()
  let added = 0,
    updated = 0
  const body = details.parse(trip.body)
  const selected = new Set(days.map((day) => day.id))
  // Snap sampled midpoints to nearby attractions so discovery clusters around
  // places worth visiting; unchanged days keep identity for the move checks.
  const originals = body.days.filter((day) => selected.has(day.id))
  const sampled = routeDays(body).filter((day) => selected.has(day.id))
  const deadline = AbortSignal.timeout(12000)
  const signal = req.signal ? AbortSignal.any([req.signal, deadline]) : deadline
  const plannedDays: RefinedDay[] =
    mode === 'seed' ? sampled : await refineDayCenters(sampled, originals, payload, signal)
  for (const [index, day] of plannedDays.entries()) {
    if (!selected.has(day.id)) continue
    const originalDay = originals[index]
    const moved = day !== originalDay
    // Keep destination listings from filling short segments on a multi-day drive.
    const radius = moved
      ? Math.min(25000, haversineM(day.center, originalDay.center) * 0.75)
      : 25000
    const reserved: Entry[] = []
    let flexibleStay: Entry | undefined
    const replaceable = new Map<string, (typeof stops)[number]>()
    for (const { stop, entry, overlay } of existing) {
      if (entry.dayId !== day.id) continue
      const key = slotKey(owner, trip.id, day.id, entry)
      const placeholder = entry.kind === 'trail' ? 'Bike ride in ' : 'Explore '
      const generic =
        !entry.discoveryId &&
        (entry.name === (placeholder + originalDay.city).slice(0, 100) ||
          (moved &&
            entry.name ===
              ((entry.kind === 'trail' ? 'Bike ride · ' : 'Scenic break · ') + day.city).slice(
                0,
                100,
              )))
      const offRoute =
        moved &&
        entry.point &&
        haversineM(day.center, entry.point) > radius &&
        haversineM(originalDay.center, entry.point) <= 25000
      const movableStay =
        entry.kind === 'camp' &&
        !entry.note &&
        entry.scheduledAt === instant(day.date, '18:00', day.timeZone) &&
        !offRoute
      if (
        mode === 'refresh' &&
        (entry.kind === 'stop' || entry.kind === 'camp' || entry.kind === 'trail') &&
        !overlay &&
        !chat.versions.length &&
        (stop.revision === 1 ||
          (generic &&
            entry.kind === 'trail' &&
            !entry.point &&
            entry.note === 'Open ride time. Choose a local route before setting out.' &&
            entry.scheduledAt === instant(day.date, '13:00', day.timeZone))) &&
        stop.requestKey === key.requestKey &&
        !entry.visitedAt &&
        (generic ||
          movableStay ||
          offRoute ||
          (entry.kind === 'trail' && !/[a-z]{3}/i.test(entry.name))) &&
        (!entry.note ||
          entry.note === 'Open ride time. Choose a local route before setting out.') &&
        !rides.some((r) => r.dayId === day.id && entry.kind === 'trail')
      ) {
        if (movableStay) flexibleStay = entry
        replaceable.set(key.requestKey, stop)
      } else reserved.push(entry)
    }
    for (const ride of rides.filter((r) => r.dayId === day.id)) {
      reserved.push({ kind: 'trail', name: 'Logged ride', dayId: day.id, scheduledAt: ride.at })
    }
    const { docs } = await payload.find({
      ...opts,
      collection: 'discoveries',
      pagination: false,
      where: {
        _status: { equals: 'published' },
        point: { near: [...day.center, 50000, 0].join(',') },
      },
    })
    const listings = docs
      .filter((p) =>
        p.kind === 'trail'
          ? true
          : p.kind === 'event'
            ? p.startsAt && p.endsAt
            : haversineM(day.center, p.point) <= radius,
      )
      .sort(
        (a, b) =>
          haversineM(day.center, a.point) - haversineM(day.center, b.point) ||
          a.id.localeCompare(b.id),
      )
    const location = day.center.join(',')
    if (
      mode !== 'seed' &&
      !day.viaName &&
      !reserved.some((p) => p.kind === 'stop' && !p.name.startsWith('Gas · ')) &&
      !listings.some((p) => p.kind === 'stop' && !p.title.startsWith('Gas · ')) &&
      !alternatives.has(location) &&
      alternatives.size < 5 &&
      hasPlacesApiKey()
    ) {
      const result = await suggestStops({
        trip: { body: { days: [day] } },
        dayId: day.id,
        payload,
        limit: 4,
        signal,
      }).catch(() => null)
      alternatives.set(
        location,
        result?.suggestions.filter((p) => haversineM(day.center, p.point) <= radius) ?? [],
      )
    }
    const options = [...(alternatives.get(location) ?? [])]
    if (hasPlacesApiKey() && mode === 'refresh') {
      for (const kind of ['camp', 'gas'] as const) {
        if (
          (kind === 'camp' && flexibleStay) ||
          listings.some((p) =>
            kind === 'camp' ? p.kind === 'camp' : p.title.startsWith('Gas · '),
          ) ||
          reserved.some((p) => (kind === 'camp' ? p.kind === 'camp' : p.name.startsWith('Gas · ')))
        )
          continue
        const places = await searchPlacesNearby({
          center: day.center,
          radiusM: radius,
          includedTypes:
            kind === 'camp' ? ['campground', 'rv_park', 'hotel', 'motel'] : ['gas_station'],
          maxResultCount: 4,
          payload,
          signal: AbortSignal.any([signal, AbortSignal.timeout(8000)]),
        }).catch(() => [])
        for (const place of places)
          options.push({
            source: 'google_places',
            kind: kind === 'camp' ? 'camp' : 'stop',
            name: kind === 'camp' ? place.name : 'Gas · ' + place.name,
            point: place.point,
          })
      }
    }
    for (const entry of planDay(day, listings, used, options, reserved, flexibleStay)) {
      const key = slotKey(owner, trip.id, day.id, entry)
      const prior = replaceable.get(key.requestKey)
      if (prior) {
        const original = savedStop.parse(prior.body)
        if (
          entry.discoveryId === original.discoveryId &&
          JSON.stringify(entry.point) === JSON.stringify(original.point) &&
          entry.name === original.name &&
          entry.scheduledAt === original.scheduledAt
        )
          continue
        // Direct MongoDB writes encode undefined optional fields as null.
        const fields = Object.fromEntries(
          Object.entries(entry).filter(([, value]) => value !== undefined),
        )
        const result = await (payload.db as MongooseAdapter).collections.stops.updateOne(
          { _id: prior.id, trip: trip.id, revision: prior.revision, requestKey: key.requestKey },
          { $set: { body: fields, at: new Date(entry.scheduledAt!) }, $inc: { revision: 1 } },
        )
        updated += result.modifiedCount
        continue
      }
      if (stops.some((p) => p.requestKey === key.requestKey)) continue
      try {
        await payload.create({
          ...opts,
          collection: 'stops',
          data: {
            revision: 1,
            ...key,
            creator: owner,
            trip: trip.id,
            body: entry,
            dayId: day.id,
            at: entry.scheduledAt!,
          },
        })
        added++
      } catch (error) {
        const concurrent = await payload.find({
          ...opts,
          collection: 'stops',
          where: { requestKey: { equals: key.requestKey } },
          limit: 1,
        })
        if (!concurrent.docs.length) throw error
      }
    }
  }
  return { added, updated }
}
