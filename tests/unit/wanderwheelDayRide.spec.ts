import type { PayloadRequest } from 'payload'
import { expect, it, vi } from 'vitest'
import { mobileEndpoints } from '@/endpoints/wanderwheel'
import * as schema from '@/lib/wanderwheel/schema'

const endpoint = mobileEndpoints.find(
  (item) => item.path === '/mobile/v1/trips/:trip/days/:day' && item.method === 'get',
)!

it('returns logged rides only on their day and keeps planned stops in the timeline', async () => {
  const tripId = 'aaaaaaaaaaaaaaaaaaaaaaaa'
  const creator = 'bbbbbbbbbbbbbbbbbbbbbbbb'
  const rideId = 'cccccccccccccccccccccccc'
  const otherRideId = 'dddddddddddddddddddddddd'
  const trip = {
    id: tripId,
    creator,
    slug: 'sample-trip',
    revision: 1,
    body: {
      title: 'Sample trip',
      origin: 'Chicago',
      originPoint: [-87.63, 41.89],
      days: [
        { id: 'day-one', date: '2026-06-16', city: 'Chicago', region: 'IL', timeZone: 'America/Chicago', center: [-87.63, 41.89] },
        { id: 'day-two', date: '2026-06-17', city: 'Madison', region: 'WI', timeZone: 'America/Chicago', center: [-89.4, 43.1] },
      ],
      currentDayId: 'day-one',
      plannedDistanceM: 0,
      traveledDistanceM: 0,
      status: 'active',
    },
    members: [],
  }
  const stop = {
    id: 'eeeeeeeeeeeeeeeeeeeeeeee',
    trip: tripId,
    creator,
    revision: 1,
    dayId: 'day-one',
    body: {
      dayId: 'day-one',
      name: 'Planned lookout',
      kind: 'stop',
      scheduledAt: '2026-06-16T21:00:00Z',
    },
  }
  const ride = (id: string, dayId: string, startedAt: string) => ({
    id,
    trip: tripId,
    creator,
    revision: 1,
    body: {
      clientId: `00000000-0000-4000-8000-${id.slice(-12)}`,
      dayId,
      name: dayId === 'day-one' ? 'Evening ride' : 'Next day ride',
      source: 'manual',
      durationS: 1200,
      distanceM: 4000,
      startedAt,
    },
  })
  const rides = [
    ride(rideId, 'day-one', '2026-06-16T22:30:00Z'),
    ride(otherRideId, 'day-two', '2026-06-17T22:30:00Z'),
  ]
  const payload = {
    db: { collections: { trips: {} } },
    logger: { error: vi.fn() },
    find: vi.fn(async ({ collection }: { collection: string }) => {
      if (collection === 'trips') return { docs: [trip] }
      if (collection === 'stops') return { docs: [stop] }
      if (collection === 'rides') return { docs: rides }
      return { docs: [] }
    }),
  }
  expect(schema.details.parse(trip.body).days).toHaveLength(2)
  rides.forEach((item) => expect(schema.ride.parse(item.body)).toBeTruthy())
  expect(schema.savedStop.parse(stop.body)).toBeTruthy()
  const requestForDay = (day: string) =>
    Object.assign(new Request(`http://localhost/api/mobile/v1/trips/${tripId}/days/${day}`), {
      routeParams: { trip: tripId, day },
      user: { id: creator, collection: 'users' },
      context: {},
      payload,
    }) as unknown as PayloadRequest

  const response = await endpoint.handler(requestForDay('day-one'))
  const result = await response.json()
  expect(response.status, JSON.stringify(result)).toBe(200)
  expect(result.timeline.map((item: { id: string }) => item.id)).toEqual([stop.id, rideId])
  expect(result.timeline[1]).toMatchObject({ kind: 'ride', status: 'logged' })
  expect(result.timeline[0]).toMatchObject({ kind: 'stop', status: 'planned' })

  const otherDayResponse = await endpoint.handler(requestForDay('day-two'))
  const otherDayResult = await otherDayResponse.json()
  expect(otherDayResult.timeline.map((item: { id: string }) => item.id)).toEqual([otherRideId])
})
