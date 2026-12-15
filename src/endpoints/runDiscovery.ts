import type { Endpoint, PayloadRequest } from 'payload'
import { adminOnly } from '@/access/adminOnly'
import { publishTripPlan } from '@/lib/wanderwheel/publishTripPlan'
import { details, localDate, savedStop } from '@/lib/wanderwheel/schema'

const discoveryTasks = [
  'enrichWanderwheelTrip',
  'ingestWanderwheelEvents',
  'ingestWanderwheelTrails',
  'ingestWanderwheelUtilities',
  'ingestWanderwheelLodging',
]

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
        {
          or: [
            { processing: { not_equals: true } },
            { updatedAt: { greater_than: new Date(Date.now() - 300000).toISOString() } },
          ],
        },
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
      // Each manual job publishes its own day even if the dashboard disconnects.
      for (const { id: dayId } of days) {
        if (queued.has(JSON.stringify([trip.id, dayId]))) continue
        await payload.jobs.queue({
          task: 'enrichWanderwheelTrip',
          input: { tripId: trip.id, dayId, publishPlan: true },
          req,
          overrideAccess: false,
        })
      }
    }
    if (!trips.hasNextPage) return tripIds
  }
}

// Read persisted entries so writes by concurrent workers are included too.
async function discoverySummary(req: PayloadRequest) {
  const opts = { req, overrideAccess: false, depth: 0, pagination: false } as const
  const { docs: trips } = await req.payload.find({
    ...opts,
    collection: 'trips',
    select: { body: true },
  })
  const days = new Map(trips.map((t) => [t.id, new Set(upcoming(t.body).map((d) => d.id))]))
  const revisions: Record<string, number> = {}
  const counts = { stops: 0, fuel: 0, stays: 0, trails: 0, openRides: 0, events: 0 }
  for (const [id, dayIds] of days) {
    if (!dayIds.size) continue
    const { docs } = await req.payload.find({
      ...opts,
      collection: 'stops',
      select: { body: true, revision: true },
      where: { and: [{ trip: { equals: id } }, { dayId: { in: [...dayIds] } }] },
    })
    for (const doc of docs) {
      const parsed = savedStop.safeParse(doc.body)
      if (!parsed.success) continue
      const entry = parsed.data
      revisions[doc.id] = doc.revision
      if (entry.kind === 'camp') counts.stays++
      else if (entry.kind === 'event') counts.events++
      else if (entry.kind === 'trail') {
        if (
          !entry.point &&
          entry.note === 'Open ride time. Choose a local route before setting out.'
        )
          counts.openRides++
        else counts.trails++
      } else if (entry.name.startsWith('Gas · ')) counts.fuel++
      else counts.stops++
    }
  }
  const { docs: jobs } = await req.payload.find({
    ...opts,
    collection: 'payload-jobs',
    select: { processing: true, hasError: true },
    where: { and: [{ taskSlug: { in: discoveryTasks } }, { completedAt: { exists: false } }] },
  })
  const queue = { processing: 0, pending: 0, failed: 0 }
  for (const job of jobs)
    queue[job.hasError ? 'failed' : job.processing ? 'processing' : 'pending']++
  return Response.json({ revisions, counts, queue })
}

export const runDiscovery: Endpoint = {
  path: '/wanderwheel/run-discovery',
  method: 'post',
  handler: async (req) => {
    if (!adminOnly({ req })) return Response.json({ error: 'Admin required' }, { status: 403 })
    if (req.query.summary === '1') return discoverySummary(req)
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
        return Response.json(
          await publishTripPlan(req, trip, days, req.query.seed === '1' ? 'seed' : 'refresh'),
        )
      } finally {
        req.context.wanderwheel = previous
      }
    }
    const tripIds = req.query.start === '1' ? await queueMissingTrips(req) : undefined
    if (tripIds && req.query.prepare === '1') {
      const jobs = await req.payload.find({
        collection: 'payload-jobs',
        req,
        overrideAccess: false,
        depth: 0,
        pagination: false,
        select: { taskSlug: true, processing: true },
        sort: 'createdAt',
        where: {
          and: [
            { taskSlug: { in: discoveryTasks } },
            { completedAt: { exists: false } },
            { hasError: { not_equals: true } },
          ],
        },
      })
      return Response.json({
        tripIds,
        jobIds: jobs.docs.filter((job) => !job.processing).map((job) => job.id),
        processing: jobs.docs.filter((job) => job.processing).length,
      })
    }
    const jobId = req.query.job
    if (jobId !== undefined && (typeof jobId !== 'string' || !/^[a-f0-9]{24}$/.test(jobId)))
      return Response.json({ error: 'Invalid job' }, { status: 400 })
    // One job per request keeps long discovery runs from sharing one HTTP timeout.
    const result = await req.payload.jobs.run({
      req,
      overrideAccess: false,
      allQueues: true,
      limit: 1,
      where: {
        ...(jobId ? { id: { equals: jobId } } : {}),
        taskSlug: {
          in: discoveryTasks,
        },
      },
    })
    const job = Object.values(result.jobStatus ?? {})[0]
    return Response.json({ status: job?.status ?? 'done', tripIds })
  },
}
