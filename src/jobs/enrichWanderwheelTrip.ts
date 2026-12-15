import type { BasePayload, TaskConfig } from 'payload'
import type { MongooseAdapter } from '@payloadcms/db-mongodb'
import { tryFetchDirectionsRoute, hasGoogleMapsApiKey } from '@/lib/wanderwheel/directions'
import { projectFuelStops } from '@/lib/wanderwheel/fuelStops'
import { refineDayCenters, routeDays } from '@/lib/wanderwheel/routeDays'
import { publishTripPlan } from '@/lib/wanderwheel/publishTripPlan'
import * as s from '@/lib/wanderwheel/schema'
import { supplementPlaces } from './wanderwheelPlaceFallback'
import { runEventsIngestion } from './ingestWanderwheelEvents'
import { runTrailsIngestion } from './ingestWanderwheelTrails'
import { runUtilitiesIngestion } from './ingestWanderwheelUtilities'
import { runLodgingIngestion } from './ingestWanderwheelLodging'

export type EnrichTripInput = {
  tripId: string
  publishPlan?: boolean
  dayId?: string
}

export type EnrichTripOutput = {
  routeWarmed: boolean
  fuelTargetsPrepared: number
  trailsIngested: number
  utilitiesIngested: number
  lodgingIngested: number
  eventsIngested: number
}

const emptyOutput = (): EnrichTripOutput => ({
  routeWarmed: false,
  fuelTargetsPrepared: 0,
  trailsIngested: 0,
  utilitiesIngested: 0,
  lodgingIngested: 0,
  eventsIngested: 0,
})

// Pre-warms everything a freshly created or edited trip will need so mobile views open with zero
// wait: road geometry, default fuel-stop Places lookups, and upcoming-day trail/utility/event
// ingestion. Every step is best-effort; each underlying runner has its own cache/dedupe keys, so
// re-running for the same trip is cheap.
export async function enrichTrip(
  payload: BasePayload,
  tripId: string,
  dayId?: string,
): Promise<EnrichTripOutput> {
  const output = emptyOutput()

  const trip = await payload.findByID({
    collection: 'trips',
    id: tripId,
    depth: 0,
    overrideAccess: true,
    disableErrors: true,
  })
  if (!trip) return output

  const parsed = s.details.safeParse(trip.body)
  if (!parsed.success) return output
  const body = parsed.data

  // 1. Route geometry (same lazy fetch + persist pattern as GET /trips/:trip/route).
  let coordinates = body.route?.coordinates
  if ((!coordinates || coordinates.length < 2) && hasGoogleMapsApiKey()) {
    try {
      const fetched = await tryFetchDirectionsRoute(
        [body.originPoint, ...body.days.map((d) => d.center)],
        { payload },
      )
      if (fetched) {
        coordinates = fetched.route.coordinates
        output.routeWarmed = true
        const db = (payload.db as MongooseAdapter).collections
        await db.trips
          ?.updateOne(
            { _id: tripId, 'body.route': { $exists: false } },
            { $set: { 'body.route': fetched.route } },
          )
          .catch(() => {})
      }
    } catch (err) {
      payload.logger.warn({ msg: 'Trip enrichment could not pre-fetch route geometry', err })
    }
  }

  // 2. Default fuel-stop lookups so the first mobile request hits warm Places caches.
  if (!dayId && coordinates && coordinates.length >= 2 && hasGoogleMapsApiKey()) {
    try {
      const fuel = await projectFuelStops({ coordinates, payload, maxTargets: 3 })
      output.fuelTargetsPrepared = fuel.targets.filter((t) => t.stations.length > 0).length
    } catch (err) {
      payload.logger.warn({ msg: 'Trip enrichment could not pre-warm fuel stops', err })
    }
  }

  // 3. Upcoming-day catalog ingestion (trails + van-life utilities + lodging),
  // max 3 day centers, snapped to nearby attractions when the midpoint is random.
  const now = new Date().toISOString()
  const planned = routeDays({
    ...body,
    route: coordinates ? { type: 'LineString', coordinates } : undefined,
  })
  const upcoming: typeof body.days = []
  const originals: typeof body.days = []
  for (let i = 0; i < planned.length && upcoming.length < 3; i++) {
    if (
      (!dayId || planned[i].id === dayId) &&
      planned[i].date >= s.localDate(now, planned[i].timeZone)
    ) {
      upcoming.push(planned[i])
      originals.push(body.days[i])
    }
  }
  const days = await refineDayCenters(upcoming, originals, payload)

  for (const day of days) {
    // Event searches use a separate provider and need not wait for Overpass.
    const events = runEventsIngestion(payload, {}, day)
      .then((result) => {
        output.eventsIngested += result.ingestedCount
      })
      .catch((err) => {
        payload.logger.warn({ msg: `Trip enrichment event ingestion failed for ${day.city}`, err })
      })
    try {
      const utilities = await runUtilitiesIngestion(payload, {
        center: day.center,
        radiusKm: 25,
        timeZone: day.timeZone,
      })
      output.utilitiesIngested += utilities.ingestedCount
    } catch (err) {
      payload.logger.warn({ msg: `Trip enrichment utility ingestion failed for ${day.city}`, err })
    }
    try {
      const lodging = await runLodgingIngestion(payload, {
        center: day.center,
        radiusKm: 25,
        timeZone: day.timeZone,
      })
      output.lodgingIngested += lodging.ingestedCount
    } catch (err) {
      payload.logger.warn({ msg: `Trip enrichment lodging ingestion failed for ${day.city}`, err })
    }
    try {
      const trails = await runTrailsIngestion(payload, {
        center: day.center,
        radiusKm: 25,
        timeZone: day.timeZone,
      })
      output.trailsIngested += trails.ingestedCount
    } catch (err) {
      payload.logger.warn({ msg: `Trip enrichment trail ingestion failed for ${day.city}`, err })
    }
    try {
      const added = await supplementPlaces(payload, day)
      output.trailsIngested += added.trail
      output.utilitiesIngested += added.stop + added.gas
      output.lodgingIngested += added.camp
    } catch (err) {
      payload.logger.warn({ msg: 'Could not supplement day discoveries', err })
    }
    await events
  }

  return output
}

export const enrichWanderwheelTripTask: TaskConfig<{
  input: EnrichTripInput
  output: EnrichTripOutput
}> = {
  slug: 'enrichWanderwheelTrip',
  label: 'Enrich Wanderwheel Trip (route, fuel, trails, utilities, events)',
  inputSchema: [
    { name: 'tripId', type: 'text', required: true },
    { name: 'dayId', type: 'text' },
    { name: 'publishPlan', type: 'checkbox' },
  ],
  handler: async ({ input, req }) => {
    const payload = req.payload
    const output = await enrichTrip(payload, input.tripId, input.dayId)
    // Only automatic plans and explicit dashboard runs opt into writes.
    // Re-read after provider calls so edits made during discovery are respected.
    if (input.publishPlan) {
      const previous = req.context.wanderwheel
      try {
        req.context.wanderwheel = true
        const trip = await payload.findByID({
          collection: 'trips',
          id: input.tripId,
          req,
          depth: 0,
          overrideAccess: false,
          disableErrors: true,
        })
        if (trip) {
          const body = s.details.parse(trip.body)
          const now = new Date().toISOString()
          const upcoming = body.days
            .filter(
              (day) =>
                (!input.dayId || day.id === input.dayId) &&
                day.date >= s.localDate(now, day.timeZone),
            )
            .slice(0, 3)
          if (upcoming.length && ['planned', 'active'].includes(body.status))
            await publishTripPlan(req, trip, upcoming, 'refresh')
        }
      } finally {
        req.context.wanderwheel = previous
      }
    }
    return { output }
  },
}
