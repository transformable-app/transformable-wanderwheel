// @vitest-environment node
import { beforeEach, expect, it, vi } from 'vitest'
import type { PayloadRequest } from 'payload'
import type { PlanSnapshot } from '@/lib/wanderwheel/planChat'
import { mobileEndpoints } from '@/endpoints/wanderwheel'

vi.mock('@/lib/wanderwheel/directions', async (original) => ({
  ...(await original<object>()),
  tryFetchDirectionsRoute: vi.fn().mockResolvedValue(null),
}))
const owner = 'a'.repeat(24),
  tripId = 'b'.repeat(24),
  stopId = 'c'.repeat(24),
  rideId = 'd'.repeat(24)
const otherTrip = 'e'.repeat(24)
type RecordDoc = {
  id: string
  revision: number
  creator: string
  trip?: string
  stop?: string | null
  dayId?: string
  body: Record<string, unknown>
}
let trip: RecordDoc & {
  slug: string
  members: { user: string; role: string }[]
  body: PlanSnapshot['body']
  planChat?: unknown
}
let records: Record<string, RecordDoc[]>
const updateOne = vi.fn(async (filter, update) => {
  if (filter.revision !== trip.revision) return { matchedCount: 0 }
  Object.assign(trip, update.$set)
  trip.revision++
  return { matchedCount: 1 }
})
const deleteOne = vi.fn(async (filter) => {
  const collection = filter._id === tripId ? 'trips' : filter._id === stopId ? 'stops' : 'rides'
  const docs = records[collection]
  const index = docs.findIndex((doc) => doc.id === filter._id && doc.revision === filter.revision)
  if (index < 0) return { deletedCount: 0 }
  docs.splice(index, 1)
  return { deletedCount: 1 }
})
const remove = vi.fn(
  async ({
    collection,
    id,
    where,
  }: {
    collection: string
    id?: string
    where?: {
      and: [{ trip: { equals: string } }, { dayId?: { equals: string }; id?: { in: string[] } }]
    }
  }) => {
    const matches = records[collection].filter((doc) =>
      id
        ? doc.id === id
        : doc.trip === where!.and[0].trip.equals &&
          (where!.and[1].dayId
            ? doc.dayId === where!.and[1].dayId!.equals
            : where!.and[1].id!.in.includes(doc.id)),
    )
    records[collection] = records[collection].filter((doc) => !matches.includes(doc))
    return { docs: matches, errors: [] }
  },
)
const update = vi.fn(async ({ collection, id, data }) => {
  Object.assign(
    records[collection].find((doc) => doc.id === id)!,
    data,
  )
})
beforeEach(() => {
  vi.clearAllMocks()
  updateOne.mockClear()
  deleteOne.mockClear()
  trip = {
    id: tripId,
    slug: 'summer',
    revision: 1,
    creator: owner,
    members: [],
    body: {
      title: 'Summer',
      origin: 'Chicago',
      originPoint: [-87, 41],
      days: [1, 2].map((n) => ({
        id: 'day-' + n,
        city: 'Chicago',
        region: 'IL',
        timeZone: 'America/Chicago',
        date: '2026-06-1' + n,
        center: [-87, 41],
      })),
      currentDayId: 'day-1',
      plannedDistanceM: 100,
      traveledDistanceM: 0,
      status: 'active',
    },
  }
  records = {
    trips: [trip],
    stops: [
      {
        id: stopId,
        revision: 2,
        creator: owner,
        trip: tripId,
        dayId: 'day-1',
        body: { kind: 'trail', name: 'Trail', dayId: 'day-1', scheduledAt: '2026-06-11T18:00:00Z' },
      },
    ],
    rides: [
      {
        id: rideId,
        revision: 3,
        creator: owner,
        trip: tripId,
        dayId: 'day-1',
        stop: stopId,
        body: { stopId, dayId: 'day-1' },
      },
    ],
    'trip-shares': [{ id: 'f'.repeat(24), revision: 1, creator: owner, trip: tripId, body: {} }],
  }
})
async function call(
  kind = 'trip',
  revision: number | null = 1,
  userId: string | null = owner,
  visible = true,
) {
  const suffix = kind === 'trip' ? '' : kind === 'day' ? '/days/:day' : `/${kind}s/:key`
  const endpoint = mobileEndpoints.find(
    (e) => e.method === 'delete' && e.path === '/mobile/v1/trips/:trip' + suffix,
  )!
  const req = {
    user: userId ? { id: userId, collection: 'users', roleNames: [] } : null,
    context: {},
    routeParams: { trip: tripId, day: 'day-1', key: kind === 'stop' ? stopId : rideId },
    url: 'http://localhost/api/mobile/v1/trips/' + tripId,
    method: 'DELETE',
    headers: new Headers(revision === null ? {} : { 'If-Match': `"${revision}"` }),
    payload: {
      db: {
        collections: {
          trips: { updateOne, deleteOne },
          stops: { deleteOne },
          rides: { deleteOne },
        },
      },
      logger: { error: vi.fn() },
      find: vi.fn(async ({ collection, where }) => ({
        docs:
          collection === 'trips'
            ? visible
              ? [trip]
              : []
            : records[collection].filter((doc) =>
                where.stop ? doc.stop === where.stop.equals : doc.trip === where.trip.equals,
              ),
      })),
      findByID: vi.fn(async ({ collection, id }) =>
        records[collection].find((doc) => doc.id === id),
      ),
      delete: remove,
      update,
    },
  } as unknown as PayloadRequest
  const response = await endpoint.handler(req)
  return {
    status: response.status,
    data: response.status === 204 ? null : await response.json(),
    req,
  }
}
it('requires authentication, visibility, ownership, and a current revision', async () => {
  expect((await call('trip', 1, null)).status).toBe(401)
  expect((await call('trip', 1, owner, false)).status).toBe(404)
  trip.members.push({ user: '9'.repeat(24), role: 'editor' })
  expect((await call('trip', 1, '9'.repeat(24))).status).toBe(403)
  trip.members[0].role = 'viewer'
  expect((await call('trip', 1, '9'.repeat(24))).status).toBe(403)
  expect((await call('trip', null)).data.error.code).toBe('REVISION_REQUIRED')
  expect((await call('trip', 9)).data.error.code).toBe('REVISION_CONFLICT')
  expect(deleteOne).not.toHaveBeenCalled()
})
it('deletes the trip and its stops, rides, and shares with request context', async () => {
  records.stops.push({ ...records.stops[0], id: '1'.repeat(24), trip: otherTrip })
  const { status, req } = await call()
  expect(status).toBe(204)
  expect(records.trips).toHaveLength(0)
  expect(records.rides).toHaveLength(0)
  expect(records['trip-shares']).toHaveLength(0)
  expect(records.stops.map((doc) => doc.trip)).toEqual([otherTrip])
  expect(
    remove.mock.calls.every(
      ([options]) => (options as unknown as { req: PayloadRequest }).req === req,
    ),
  ).toBe(true)
})
it('removes a day and its entries, chooses a current day, and invalidates old plan history', async () => {
  expect((await call('day')).status).toBe(204)
  expect(trip.body.days.map((day) => day.id)).toEqual(['day-2'])
  expect(trip.body.currentDayId).toBe('day-2')
  expect(trip.revision).toBe(2)
  expect(trip.planChat).toEqual({ stops: [], versions: [] })
  expect(records.stops).toHaveLength(0)
  expect(records.rides).toHaveLength(0)
  expect(records['trip-shares']).toHaveLength(1)
  expect((await call('day', 2)).status).toBe(404)
})
it('protects the last day and rejects entries from another trip', async () => {
  trip.body.days.pop()
  expect((await call('day')).data.error.code).toBe('LAST_DAY_REQUIRED')
  records.stops[0].trip = otherTrip
  expect((await call('stop', 2)).status).toBe(404)
  expect(deleteOne).not.toHaveBeenCalled()
})
it('deletes a stop while preserving and unlinking its ride', async () => {
  expect((await call('stop', 2)).status).toBe(204)
  expect(records.stops).toHaveLength(0)
  expect(records.rides[0].stop).toBeNull()
  expect(records.rides[0].body.stopId).toBeUndefined()
  expect(records.rides[0].revision).toBe(4)
})
it('honors overlay revisions and effective day assignments', async () => {
  const stop = records.stops[0]
  trip.planChat = {
    stops: [
      { id: stopId, baseRevision: 2, revision: 1000002, body: { ...stop.body, dayId: 'day-2' } },
    ],
    versions: [],
  }
  expect((await call('stop', 2)).status).toBe(412)
  expect((await call('day')).status).toBe(204)
  expect(records.stops).toHaveLength(1)
  expect((await call('stop', 1000002)).status).toBe(204)
})
it('deletes a ride without deleting the trail stop', async () => {
  expect((await call('ride', 3)).status).toBe(204)
  expect(records.rides).toHaveLength(0)
  expect(records.stops).toHaveLength(1)
})
it('rejects a concurrent revision change at the atomic delete', async () => {
  deleteOne.mockResolvedValueOnce({ deletedCount: 0 })
  expect((await call()).data.error.code).toBe('REVISION_CONFLICT')
  expect(remove).not.toHaveBeenCalled()
})
