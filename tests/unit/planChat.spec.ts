// @vitest-environment node
import { beforeEach, expect, it, vi } from 'vitest'
import { revisePlan, validatePlan, type PlanSnapshot } from '@/lib/wanderwheel/planChat'
import { generateStructuredJson } from '@/lib/wanderwheel/gemini'
vi.mock('@/lib/wanderwheel/gemini', () => ({ generateStructuredJson: vi.fn() }))
const current: PlanSnapshot = {
  body: {
    title: 'Summer trip',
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
    traveledDistanceM: 500,
    status: 'active',
  },
  stops: [
    {
      id: 'a'.repeat(24),
      baseRevision: 1,
      revision: 1,
      body: {
        dayId: 'day-1',
        name: 'River trail',
        kind: 'trail',
        scheduledAt: '2026-06-16T18:00:00Z',
      },
    },
  ],
}
const scenery = {
  terrain: 'mountains',
  horizon: 'peaks',
  water: 'lake',
  vegetation: 'pines',
  architecture: 'cabins',
  accent: 'bridge',
  palette: 'alpine',
} as const
beforeEach(() => vi.clearAllMocks())
it('changes an existing stop schedule and preserves distance, progress and identities', async () => {
  const { title, origin, originPoint, days } = current.body
  vi.mocked(generateStructuredJson).mockResolvedValue({
    reply: 'Moved the ride later.',
    plan: {
      title,
      origin,
      originPoint,
      days,
      stops: [
        {
          id: current.stops[0].id,
          body: { ...current.stops[0].body, scheduledAt: '2026-06-16T20:00:00Z' },
        },
      ],
    },
  })
  const result = await revisePlan('Ride later', current, [])
  expect(result.snapshot?.body).toEqual(current.body)
  expect(result.snapshot?.stops[0]).toEqual({
    ...current.stops[0],
    body: { ...current.stops[0].body, scheduledAt: '2026-06-16T20:00:00Z' },
  })
  expect(current.stops[0].body.scheduledAt).toBe('2026-06-16T18:00:00Z')
  expect(vi.mocked(generateStructuredJson).mock.calls[0][0].useSearchGrounding).toBeUndefined()
})
it('can answer without writing a plan version', async () => {
  vi.mocked(generateStructuredJson).mockResolvedValue({
    reply: 'What time would you prefer?',
    plan: null,
  })
  expect(await revisePlan('Make it later', current, [])).toEqual({
    reply: 'What time would you prefer?',
    snapshot: null,
  })
})
it('rejects invented stop identities, progress edits, and dates outside the local day', () => {
  const next = structuredClone(current)
  next.stops[0].id = 'b'.repeat(24)
  expect(() => validatePlan(next, current)).toThrow('PLAN_STOPS_PROTECTED')
  next.stops = structuredClone(current.stops)
  next.body.traveledDistanceM = 0
  expect(() => validatePlan(next, current)).toThrow('PLAN_HISTORY_PROTECTED')
  next.body = structuredClone(current.body)
  next.stops[0].body.scheduledAt = '2026-06-17T18:00:00Z'
  expect(() => validatePlan(next, current)).toThrow('DATE_OUTSIDE_DAY')
})
it('rejects setting a new or changed day date in the past', async () => {
  const { tripCreate, localDate } = await import('@/lib/wanderwheel/schema')
  const next = structuredClone(current)
  next.body.days[0].date = '2020-01-01'
  expect(() => validatePlan(next, current)).toThrow('PAST_DATE_NOT_ALLOWED')

  const baseTrip = {
    clientId: '11111111-1111-4111-8111-111111111111',
    title: 'Test Trip',
    origin: 'Portland, OR',
    originPoint: [-122.6765, 45.5231] as [number, number],
    currentDayId: 'day-1',
    plannedDistanceM: 1000,
    traveledDistanceM: 0,
    status: 'planned' as const,
    days: [
      {
        id: 'day-1',
        date: '2020-01-01',
        city: 'Astoria',
        region: 'OR',
        timeZone: 'America/Los_Angeles',
        center: [-123.8313, 46.1879] as [number, number],
      },
    ],
  }
  expect(tripCreate.safeParse(baseTrip).success).toBe(false)
  const today = localDate(new Date().toISOString(), 'America/Los_Angeles')
  expect(
    tripCreate.safeParse({
      ...baseTrip,
      days: [{ ...baseTrip.days[0], date: today }],
    }).success,
  ).toBe(true)
})

it('assigns journal IDs to new stops and allows removal of an unprotected stop', async () => {
  const body = { ...current.stops[0].body, name: 'Museum', kind: 'stop' }
  vi.mocked(generateStructuredJson).mockResolvedValue({
    reply: 'Replaced',
    plan: { stops: [{ body }], removeStopIds: [current.stops[0].id] },
  })
  const { snapshot } = await revisePlan('Replace the trail with a museum', current, [])
  expect(snapshot?.stops).toHaveLength(1)
  expect(snapshot?.stops[0].id).toMatch(/^[a-f0-9]{24}$/)
  expect(snapshot?.stops[0].id).not.toBe(current.stops[0].id)
  expect(snapshot?.stops[0].body).toEqual(body)
})

it('reads legacy optional nulls and preserves omitted fields on partial edits', async () => {
  const { readPlanState } = await import('@/lib/wanderwheel/planChat')
  const old = current.stops[0]
  const state = readPlanState({
    versions: [],
    stops: [{ ...old, body: { ...old.body, mediaIds: null, visitedAt: null } }],
  })
  expect(state.stops).toEqual(current.stops)
  vi.mocked(generateStructuredJson).mockResolvedValue({
    reply: 'Renamed',
    plan: { stops: [{ id: old.id, body: { name: 'New trail' } }] },
  })
  const { snapshot } = await revisePlan('Rename the trail', current, [])
  expect(snapshot?.stops[0].body).toEqual({ ...old.body, name: 'New trail' })
  expect(Object.values(snapshot!.stops[0].body)).not.toContain(undefined)
})

it('preserves omitted scenery only for the same destination and tolerates malformed AI artwork', async () => {
  const saved = structuredClone(current)
  saved.body.days[0].scenery = scenery
  const day = current.body.days[0]
  for (const candidate of [
    day,
    { ...day, scenery: { ...scenery, terrain: 'volcano' } },
    { ...day, city: 'Evanston' },
  ]) {
    vi.mocked(generateStructuredJson).mockImplementationOnce(async ({ zodSchema }) =>
      zodSchema!.parse({ reply: 'Updated', plan: { days: [candidate] } }),
    )
    const result = await revisePlan('Update the day', saved, [])
    expect(result.snapshot?.body.days[0].scenery).toEqual(
      candidate.city === day.city ? scenery : undefined,
    )
  }
})

it('keeps omitted stops and rejects explicit removal of ride-linked stops', async () => {
  vi.mocked(generateStructuredJson).mockResolvedValueOnce({
    reply: 'Renamed trip',
    plan: { title: 'Chicago' },
  })
  const { snapshot } = await revisePlan('Rename trip', current, [])
  expect(snapshot?.stops).toEqual(current.stops)
  const id = current.stops[0].id
  vi.mocked(generateStructuredJson).mockResolvedValueOnce({
    reply: 'Removed',
    plan: { removeStopIds: [id] },
  })
  await expect(revisePlan('Remove trail', current, [], undefined, [id])).rejects.toThrow(
    'PLAN_STOPS_PROTECTED',
  )
})
