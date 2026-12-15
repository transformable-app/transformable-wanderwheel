import type { Endpoint, PayloadRequest } from 'payload'
import { adminOnly } from '@/access/adminOnly'
import { publishTripPlan } from '@/lib/wanderwheel/publishTripPlan'
import { details, localDate } from '@/lib/wanderwheel/schema'

function upcoming(body: unknown) {
  const parsed = details.safeParse(body)
  if (!parsed.success || !['planned', 'active'].includes(parsed.data.status)) return []
  const now = new Date().toISOString()
  return parsed.data.days.filter((day) => day.date >= localDate(now, day.timeZone))
}

async function queueMissingTrips(req: PayloadRequest) {
  const { payload } = req
  const pending = await payload.find({
    collection: 'payload-jobs',
    req,
    overrideAccess: false,
    pagination: false,
    depth: 0,
    select: { input: true },
    where: {
      and: [
        { taskSlug: { equals: 'enrichWanderwheelTrip' } },
        { completedAt: { exists: false } },
        { hasError: { not_equals: true } },
      ],
    },
  })
  const queued = new Set(
    pending.docs.map(({ input }) => {
      if (!input || typeof input !== 'object' || !('tripId' in input)) return ''
      return JSON.stringify([input.tripId, 'dayId' in input ? input.dayId : null])
    }),
  )
  const tripIds: string[] = []
  for (let page = 1; ; page++) {
    const trips = await payload.find({
      collection: 'trips',
      req,
      overrideAccess: false,
      depth: 0,
      page,
      limit: 50,
      sort: 'id',
      select: { body: true },
    })
    for (const trip of trips.docs) {
      const days = upcoming(trip.body)
      if (!days.length) continue
      tripIds.push(trip.id)
      // A normal enrichment job handles the first three days. The manual run
      // also covers every remaining day in its own request.
      for (const dayId of [undefined, ...days.slice(3).map((day) => day.id)]) {
        if (queued.has(JSON.stringify([trip.id, dayId]))) continue
        await payload.jobs.queue({
          task: 'enrichWanderwheelTrip',
          input: { tripId: trip.id, ...(dayId ? { dayId } : {}) },
          req,
          overrideAccess: false,
        })
      }
    }
    if (!trips.hasNextPage) return tripIds
  }
}

export const runDiscovery: Endpoint = {
  path: '/wanderwheel/run-discovery',
  method: 'post',
  handler: async (req) => {
    if (!adminOnly({ req })) return Response.json({ error: 'Admin required' }, { status: 403 })
    const id = req.query.publish
    if (id !== undefined) {
      if (typeof id !== 'string' || !/^[a-f0-9]{24}$/.test(id))
        return Response.json({ error: 'Invalid trip' }, { status: 400 })
      const trip = await req.payload.findByID({
        collection: 'trips',
        id,
        req,
        depth: 0,
        overrideAccess: false,
        disableErrors: true,
      })
      const days = upcoming(trip?.body)
      if (!trip || !days.length) return Response.json({ added: 0, updated: 0 })
      const previous = req.context.wanderwheel
      try {
        req.context.wanderwheel = true
        return Response.json(await publishTripPlan(req, trip, days, 'refresh'))
      } finally {
        req.context.wanderwheel = previous
      }
    }
    const tripIds = req.query.start === '1' ? await queueMissingTrips(req) : undefined
    // One job per request keeps long discovery runs from sharing one HTTP timeout.
    const result = await req.payload.jobs.run({
      req,
      overrideAccess: false,
      allQueues: true,
      limit: 1,
      where: {
        taskSlug: {
          in: [
            'enrichWanderwheelTrip',
            'ingestWanderwheelEvents',
            'ingestWanderwheelTrails',
            'ingestWanderwheelUtilities',
            'ingestWanderwheelLodging',
          ],
        },
      },
    })
    const job = Object.values(result.jobStatus ?? {})[0]
    return Response.json({ status: job?.status ?? 'done', tripIds })
  },
}
