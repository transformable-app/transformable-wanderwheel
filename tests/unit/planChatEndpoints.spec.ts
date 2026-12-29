// @vitest-environment node
import { beforeEach, expect, it, vi } from 'vitest'
import type { PayloadRequest } from 'payload'
import { mobileEndpoints } from '@/endpoints/wanderwheel'
import type { PlanSnapshot, PlanState } from '@/lib/wanderwheel/planChat'
import { revisePlan } from '@/lib/wanderwheel/planChat'
vi.mock('@/lib/wanderwheel/planChat', async (original) => ({
  ...(await original<object>()),
  revisePlan: vi.fn(),
}))
vi.mock('@/lib/wanderwheel/cache', () => ({
  getCached: vi.fn().mockResolvedValue(true),
  setCached: vi.fn(),
}))
const uid = 'a'.repeat(24),
  tripId = 'b'.repeat(24),
  stopId = 'c'.repeat(24)
let trip: {
  id: string
  slug: string
  creator: string
  revision: number
  members: { user: string; role: string }[]
  body: PlanSnapshot['body']
  planChat?: PlanState
}
let stop: {
  id: string
  revision: number
  trip: string
  creator: string
  dayId: string
  body: PlanSnapshot['stops'][number]['body']
}
const updateOne = vi.fn(async (query, update) => {
  if (query.revision !== trip.revision) return { matchedCount: 0 }
  Object.assign(trip, structuredClone(update.$set))
  trip.revision++
  return { matchedCount: 1 }
})
let standalone = false
let savedStops: (typeof stop)[]
let rides: object[]
const createStops = vi.fn(async (docs: { _id: string }[]) => {
  savedStops.push(...docs.map((doc) => ({ ...stop, ...doc, id: doc._id })))
})
const deleteStop = vi.fn(async ({ _id }: { _id: string }) => {
  savedStops = savedStops.filter((doc) => doc.id !== _id)
  return { deletedCount: 1 }
})
let freePromptsUsed: number | undefined
type PromptClause = { freeAiPromptsUsed?: { $exists?: boolean; $lt?: number } }
const userUpdateOne = vi.fn(async (filter: { $or?: PromptClause[] }, update: { $inc?: { freeAiPromptsUsed?: number } }) => {
  const inc = update.$inc?.freeAiPromptsUsed ?? 0
  if (inc > 0 && filter.$or) {
    // Emulate the atomic conditional reservation the endpoint relies on.
    const allowed = filter.$or.some((clause) => {
      if (clause.freeAiPromptsUsed?.$exists === false) return freePromptsUsed === undefined
      const lt = clause.freeAiPromptsUsed?.$lt
      return lt !== undefined && (freePromptsUsed === undefined || freePromptsUsed < lt)
    })
    if (!allowed) return { matchedCount: 0 }
    freePromptsUsed = (freePromptsUsed ?? 0) + inc
    return { matchedCount: 1 }
  }
  if (inc < 0) {
    freePromptsUsed = (freePromptsUsed ?? 0) + inc
    return { matchedCount: 1 }
  }
  return { matchedCount: 0 }
})
const freeUser = { tier: 'free', source: 'manual', expiresAt: null }
beforeEach(() => {
  standalone = false
  vi.clearAllMocks()
  freePromptsUsed = undefined
  trip = {
    id: tripId,
    slug: 'summer',
    creator: uid,
    revision: 1,
    members: [],
    body: {
      title: 'Summer',
      origin: 'Chicago',
      originPoint: [-87.63, 41.89],
      days: [
        {
          id: 'day-1',
          date: '2026-06-16',
          city: 'Chicago',
          region: 'IL',
          timeZone: 'America/Chicago',
          center: [-87.63, 41.89],
        },
      ],
      currentDayId: 'day-1',
      plannedDistanceM: 1000,
      traveledDistanceM: 0,
      status: 'active',
    },
  }
  stop = {
    id: stopId,
    revision: 1,
    trip: tripId,
    creator: uid,
    dayId: 'day-1',
    body: { dayId: 'day-1', name: 'Lunch', kind: 'stop', scheduledAt: '2026-06-16T18:00:00Z' },
  }
  savedStops = [stop]
  rides = []
  vi.mocked(revisePlan).mockImplementation(async (_message, current) => {
    const snapshot = structuredClone(current)
    snapshot.body.title = 'Relaxed summer'
    snapshot.stops[0].body.scheduledAt = '2026-06-16T20:00:00Z'
    return { reply: 'Moved lunch later.', snapshot }
  })
})
async function call(
  action: 'chat' | 'rollback' | 'versions' | 'day',
  body?: object,
  revision = trip.revision,
  userId = uid,
  entitlements?: { tier: string; source?: string; expiresAt?: string | null },
) {
  const path =
    action === 'day' ? '/mobile/v1/trips/:trip/days/:day' : '/mobile/v1/trips/:trip/plan/' + action
  const endpoint = mobileEndpoints.find((e) => e.path === path)!
  const request = {
    user: { id: userId, collection: 'users', roleNames: [], entitlements },
    context: {},
    routeParams: { trip: tripId, day: 'day-1' },
    url: 'http://localhost/api/mobile/v1/trips/' + tripId + '/plan/' + action,
    method: action === 'day' || action === 'versions' ? 'GET' : 'POST',
    headers: new Headers({ 'If-Match': '"' + revision + '"' }),
    json: async () => body,
    payload: {
      db: {
        transactionOptions: standalone ? false : {},
        beginTransaction: async () => (standalone ? null : 'tx'),
        commitTransaction: vi.fn(),
        rollbackTransaction: vi.fn(),
        sessions: { tx: {} },
        collections: {
          trips: { updateOne },
          users: { updateOne: userUpdateOne },
          stops: { create: createStops, deleteOne: deleteStop },
          rides: { exists: () => (standalone ? null : { session: async () => null }) },
        },
      },
      logger: { error: vi.fn() },
      find: async ({ collection }: { collection: string }) => ({
        docs:
          collection === 'trips'
            ? [structuredClone(trip)]
            : collection === 'stops'
              ? structuredClone(savedStops)
              : collection === 'rides'
                ? rides
                : [],
      }),
    },
  } as unknown as PayloadRequest
  const response = await endpoint.handler(request)
  return { status: response.status, data: await response.json() }
}
it('atomically saves the original and edited plan, then restores the original as a new version', async () => {
  const edited = await call('chat', { message: 'Lunch later' })
  expect(edited.status).toBe(200)
  expect(edited.data.versions).toHaveLength(2)
  expect(edited.data.versions[0].snapshot).toBeUndefined()
  expect(trip.body.title).toBe('Relaxed summer')
  expect(trip.planChat!.stops[0].body.scheduledAt).toBe('2026-06-16T20:00:00Z')
  const restored = await call('rollback', { versionId: edited.data.versions[0].id })
  expect(restored.status).toBe(200)
  expect(trip.body.title).toBe('Summer')
  expect(trip.revision).toBe(3)
  expect(restored.data.versions).toHaveLength(3)
  expect(trip.planChat!.stops[0].body.scheduledAt).toBe('2026-06-16T18:00:00Z')
  expect(stop.body.scheduledAt).toBe('2026-06-16T18:00:00Z')
})
it('rejects stale changes and viewer writes without invoking Gemini', async () => {
  expect((await call('chat', { message: 'Change' }, 2)).status).toBe(412)
  trip.members = [{ user: 'd'.repeat(24), role: 'viewer' }]
  expect((await call('chat', { message: 'Change' }, 1, 'd'.repeat(24))).status).toBe(403)
  expect(revisePlan).not.toHaveBeenCalled()
  expect(updateOne).not.toHaveBeenCalled()
})
it('leaves the plan untouched if Gemini fails or a concurrent edit wins', async () => {
  vi.mocked(revisePlan).mockRejectedValueOnce(new Error('Offline'))
  expect((await call('chat', { message: 'Change' })).status).toBe(500)
  expect(trip.revision).toBe(1)
  vi.mocked(revisePlan).mockImplementationOnce(async (_message, current) => {
    trip.revision++
    return { reply: 'Updated', snapshot: current }
  })
  expect((await call('chat', { message: 'Change' })).status).toBe(412)
  expect(trip.planChat).toBeUndefined()
})
it('preserves a stop logged after an AI edit when rolling back', async () => {
  const edited = await call('chat', { message: 'Lunch later' })
  trip.planChat!.stops[0].body.visitedAt = '2026-06-16T20:00:00Z'
  const restored = await call('rollback', { versionId: edited.data.versions[0].id })
  expect(restored.status).toBe(200)
  expect(trip.planChat!.stops[0].body.visitedAt).toBe('2026-06-16T20:00:00Z')
})
it('charges each free AI prompt against the lifetime pool and blocks the sixth', async () => {
  for (let i = 0; i < 5; i++) {
    const sent = await call('chat', { message: 'Move stop ' + i }, trip.revision, uid, freeUser)
    expect(sent.status).toBe(200)
  }
  expect(freePromptsUsed).toBe(5)
  expect(revisePlan).toHaveBeenCalledTimes(5)
  const blocked = await call('chat', { message: 'One more' }, trip.revision, uid, freeUser)
  expect(blocked.status).toBe(402)
  expect(blocked.data.error.code).toBe('FREE_PROMPT_LIMIT_REACHED')
  expect(revisePlan).toHaveBeenCalledTimes(5)
})
it('releases the prompt slot when a free request fails before saving', async () => {
  vi.mocked(revisePlan).mockRejectedValueOnce(new Error('Offline'))
  const failed = await call('chat', { message: 'Change' }, trip.revision, uid, freeUser)
  expect(failed.status).toBe(500)
  expect(freePromptsUsed).toBe(0)
  const retry = await call('chat', { message: 'Change' }, trip.revision, uid, freeUser)
  expect(retry.status).toBe(200)
  expect(freePromptsUsed).toBe(1)
})
it('never charges paid accounts or rollbacks for prompts', async () => {
  const paid = await call('chat', { message: 'Change' })
  expect(paid.status).toBe(200)
  expect(userUpdateOne).not.toHaveBeenCalled()
  expect(freePromptsUsed).toBeUndefined()

  const restored = await call(
    'rollback',
    { versionId: paid.data.versions[0].id },
    trip.revision,
    uid,
    freeUser,
  )
  expect(restored.status).toBe(200)
  expect(userUpdateOne).not.toHaveBeenCalled()
  expect(freePromptsUsed).toBeUndefined()
})

it('replaces a stop in the journal and restores both records on rollback', async () => {
  const addedId = 'e'.repeat(24)
  vi.mocked(revisePlan).mockImplementationOnce(async (_, current) => ({
    reply: 'Replaced lunch',
    snapshot: {
      ...current,
      stops: [
        {
          id: addedId,
          baseRevision: 0,
          revision: 1,
          body: { ...stop.body, name: 'Museum' },
        },
      ],
    },
  }))
  const edited = await call('chat', { message: 'Replace lunch with a museum' })
  expect(edited.status).toBe(200)
  expect(savedStops.map((s) => s.id)).toEqual([addedId])
  expect(savedStops[0].body.name).toBe('Museum')
  const restored = await call('rollback', { versionId: edited.data.versions[0].id })
  expect(restored.status).toBe(200)
  expect(savedStops.map((s) => s.id)).toEqual([stopId])
  expect(savedStops[0].body.name).toBe('Lunch')
  const replay = await call('rollback', { versionId: edited.data.versions[1].id })
  expect(replay.status).toBe(200)
  expect(savedStops.map((s) => s.id)).toEqual([addedId])
})

it.each(['photos', 'ride', 'visited'])(
  'blocks removal with %s and refunds the prompt',
  async (kind) => {
    if (kind === 'photos') stop.body.mediaIds = ['f'.repeat(24)]
    if (kind === 'visited') stop.body.visitedAt = stop.body.scheduledAt
    if (kind === 'ride')
      rides = [
        {
          stop: stopId,
          body: {
            name: 'Ride',
            dayId: 'day-1',
            startedAt: stop.body.scheduledAt,
            source: 'manual',
            clientId: '11111111-1111-4111-8111-111111111111',
            distanceM: 500,
            durationS: 60,
          },
        },
      ]
    vi.mocked(revisePlan).mockImplementationOnce(async (_, current) => ({
      reply: 'Removed',
      snapshot: { ...current, stops: [] },
    }))
    const result = await call('chat', { message: 'Remove lunch' }, 1, uid, freeUser)
    expect(result.status).toBe(422)
    expect(result.data.error.code).toBe('LOGGED_ACTIVITY_PROTECTED')
    expect(deleteStop).not.toHaveBeenCalled()
    expect(updateOne).not.toHaveBeenCalled()
    expect(freePromptsUsed).toBe(0)
  },
)

it('saves, reloads, edits and rolls back stop changes without Mongo sessions', async () => {
  standalone = true
  const addedId = 'e'.repeat(24)
  vi.mocked(revisePlan).mockImplementationOnce(async (_, current) => ({
    reply: 'Replaced lunch',
    snapshot: {
      ...current,
      stops: [
        {
          id: addedId,
          baseRevision: 0,
          revision: 1,
          body: { ...stop.body, name: 'Museum' },
        },
      ],
    },
  }))
  const edited = await call('chat', { message: 'Replace lunch with a museum' })
  expect(edited.status).toBe(200)
  expect((await call('day')).data.timeline).toMatchObject([{ id: addedId, name: 'Museum' }])
  expect((await call('chat', { message: 'Move the museum later' })).status).toBe(200)
  expect((await call('day')).data.timeline).toMatchObject([
    { id: addedId, scheduledAt: '2026-06-16T20:00:00Z' },
  ])
  expect((await call('rollback', { versionId: edited.data.versions[0].id })).status).toBe(200)
  expect((await call('day')).data.timeline).toMatchObject([{ id: stopId, name: 'Lunch' }])
  expect(deleteStop).not.toHaveBeenCalled()
  expect(createStops).not.toHaveBeenCalled()
})
