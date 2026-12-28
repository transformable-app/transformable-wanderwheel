// @vitest-environment node
import { expect, it } from 'vitest'
import { applyScheduledProgress } from '@/lib/wanderwheel/progress'
import { settingsFor } from '@/lib/wanderwheel/progressDefaults'
import { tripPatch } from '@/lib/wanderwheel/schema'
import { advanceWanderwheelProgressTask } from '@/jobs/advanceWanderwheelProgress'
import { mobileEndpoints } from '@/endpoints/wanderwheel'
import type { PayloadRequest } from 'payload'

const uid = 'a'.repeat(24)
const tripId = 'b'.repeat(24)
const progressEndpoint = mobileEndpoints.find(
  (endpoint) => endpoint.path === '/mobile/v1/trips/:trip/progress',
)!

it('keeps server-owned progress fields out of normal trip patches and schedules the worker', () => {
  expect(tripPatch.safeParse({ arrivedDayIds: ['day-1'] }).success).toBe(false)
  expect(tripPatch.safeParse({ progressUpdatedAt: '2026-06-01T12:00:00.000Z' }).success).toBe(false)
  expect(advanceWanderwheelProgressTask.schedule?.[0]).toMatchObject({
    cron: '*/15 * * * *',
    queue: 'wanderwheel-progress',
  })
})

it('advances scheduled days and estimated distance without rewinding manual progress', () => {
  const body: Parameters<typeof applyScheduledProgress>[0] = {
    days: [
      { id: 'day-1', date: '2026-06-01', timeZone: 'America/Chicago' },
      { id: 'day-2', date: '2026-06-02', timeZone: 'America/Chicago' },
    ],
    currentDayId: 'day-1',
    plannedDistanceM: 1000,
    traveledDistanceM: 700,
    status: 'planned',
    progressSettings: {
      mode: 'schedule',
      autoAdvanceDay: true,
      autoUpdateDistance: true,
      autoUpdateStatus: true,
      autoDetectArrivals: true,
      autoCompleteTrip: true,
      backgroundTracking: false,
      paused: false,
    },
  }
  const sameDay = applyScheduledProgress(body, new Date('2026-06-02T16:00:00.000Z'), 500)
  expect(sameDay?.body.currentDayId).toBe('day-2')
  expect(sameDay?.body.traveledDistanceM).toBe(700)
  expect(sameDay?.body.status).toBe('active')
  const nextDay = applyScheduledProgress(
    { ...body, traveledDistanceM: 200 },
    new Date('2026-06-03T16:00:00.000Z'),
    500,
  )
  expect(nextDay?.body.traveledDistanceM).toBe(1000)
  expect(nextDay?.body.status).toBe('completed')
  expect(nextDay?.body.arrivedDayIds).toEqual(['day-1', 'day-2'])
})

it('deduplicates GPS events, rejects a second device, and does not expose coordinates', async () => {
  const trip = {
    id: tripId,
    slug: 'trip',
    creator: uid,
    revision: 1,
    members: [],
    body: {
      title: 'Trip',
      origin: 'Chicago',
      originPoint: [-87, 41],
      days: [
        {
          id: 'day-1',
          date: '2026-06-01',
          city: 'Chicago',
          region: 'IL',
          timeZone: 'America/Chicago',
          center: [-87, 41],
        },
      ],
      currentDayId: 'day-1',
      plannedDistanceM: 1000,
      traveledDistanceM: 0,
      status: 'planned',
      progressSettings: {
        mode: 'gps',
        autoAdvanceDay: true,
        autoUpdateDistance: true,
        autoUpdateStatus: true,
        autoDetectArrivals: true,
        autoCompleteTrip: false,
        backgroundTracking: true,
        paused: false,
      },
    },
    progressState: undefined as
      undefined | { deviceId: string; sequence: number; clientIds: string[] },
  }
  const deviceId = '11111111-1111-4111-8111-111111111111'
  const clientId = '22222222-2222-4222-8222-222222222222'
  const updateOne = async (
    query: Record<string, unknown>,
    update: { $set: Record<string, unknown>; $inc: { revision: number } },
  ) => {
    if (query.revision !== trip.revision || query.creator !== uid) return { matchedCount: 0 }
    Object.assign(trip, structuredClone(update.$set))
    trip.revision += update.$inc.revision
    return { matchedCount: 1 }
  }
  const request = (revision: number, input: object, member = uid) =>
    ({
      user: { id: member, collection: 'users', roleNames: [] },
      context: {},
      routeParams: { trip: tripId },
      url: `http://localhost/api/mobile/v1/trips/${tripId}/progress`,
      method: 'POST',
      headers: new Headers({ 'If-Match': `"${revision}"` }),
      json: async () => input,
      payload: {
        db: {
          collections: {
            trips: { updateOne, findById: async () => ({ progressState: trip.progressState }) },
          },
        },
        logger: { error: () => {} },
        find: async ({ collection }: { collection: string }) => ({
          docs: collection === 'trips' ? [structuredClone(trip)] : [],
        }),
        findByID: async ({ collection }: { collection: string }) =>
          collection === 'trips' ? structuredClone(trip) : { roleNames: [] },
      },
    }) as unknown as PayloadRequest
  const body = {
    clientId,
    deviceId,
    sequence: 1,
    distanceM: 250,
    observedAt: '2026-06-01T12:00:00.000Z',
    arrivedDayId: 'day-1',
  }
  const first = await progressEndpoint.handler(request(1, body))
  const firstJson = await first.json()
  expect(first.status).toBe(200)
  expect(firstJson.traveledDistanceM).toBe(250)
  expect(firstJson.status).toBe('active')
  expect(JSON.stringify(firstJson)).not.toContain('deviceId')
  expect(JSON.stringify(firstJson)).not.toContain('latitude')
  const replay = await progressEndpoint.handler(request(1, body))
  expect(replay.status).toBe(200)
  expect((await replay.json()).revision).toBe(2)
  const secondDevice = await progressEndpoint.handler(
    request(2, {
      ...body,
      clientId: '33333333-3333-4333-8333-333333333333',
      deviceId: '44444444-4444-4444-8444-444444444444',
      sequence: 2,
    }),
  )
  expect(secondDevice.status).toBe(409)
  expect((await secondDevice.json()).error.code).toBe('DEVICE_MISMATCH')
})

it('respects Chicago midnight and never estimates GPS mileage or enables background collection by default', () => {
  const trip = {
    days: [
      { id: 'a', date: '2026-06-01', timeZone: 'America/Chicago' },
      { id: 'b', date: '2026-06-02', timeZone: 'America/Chicago' },
    ],
    currentDayId: 'a',
    plannedDistanceM: 1000,
    traveledDistanceM: 22,
    status: 'active' as const,
    progressSettings: settingsFor('gps'),
  }
  expect(trip.progressSettings).toMatchObject({
    paused: false,
    backgroundTracking: false,
    autoCompleteTrip: false,
  })
  expect(applyScheduledProgress(trip, new Date('2026-06-02T04:59Z'))).toBeNull()
  const midnight = new Date('2026-06-02T05:00Z')
  expect(applyScheduledProgress(trip, midnight)?.body).toMatchObject({
    currentDayId: 'b',
    traveledDistanceM: 22,
  })
  expect(
    applyScheduledProgress(
      { ...trip, progressSettings: { ...trip.progressSettings, paused: true } },
      midnight,
    ),
  ).toBeNull()
  expect(
    applyScheduledProgress({ ...trip, progressSettings: settingsFor('manual') }, midnight),
  ).toBeNull()
  expect(
    applyScheduledProgress({ ...trip, progressSettings: settingsFor('schedule') }, midnight)?.body
      .traveledDistanceM,
  ).toBe(500)
})
