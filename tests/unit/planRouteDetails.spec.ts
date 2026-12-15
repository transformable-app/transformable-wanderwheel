// @vitest-environment node
import { beforeEach, expect, it, vi } from 'vitest'
import { planRouteDetails } from '@/lib/wanderwheel/planRouteDetails'
import { hasGeminiApiKey } from '@/lib/wanderwheel/gemini'
import { searchPlaces } from '@/lib/wanderwheel/geocode'
import { revisePlan } from '@/lib/wanderwheel/planChat'
import { details, tripCreate } from '@/lib/wanderwheel/schema'

vi.mock('@/lib/wanderwheel/gemini', () => ({ hasGeminiApiKey: vi.fn() }))
vi.mock('@/lib/wanderwheel/geocode', () => ({ searchPlaces: vi.fn() }))
vi.mock('@/lib/wanderwheel/planChat', () => ({ revisePlan: vi.fn() }))

const body = details.parse({
  title: 'Mountain trip',
  origin: 'Nashville',
  originPoint: [-86.78, 36.16],
  routeDetails: 'Stay overnight in Asheville on the first night.',
  days: [1, 2].map((n) => ({
    id: `day-${n}`,
    date: `2026-12-1${n}`,
    city: 'Charlotte',
    region: 'NC',
    center: [-80.84, 35.22],
    timeZone: 'America/New_York',
  })),
  currentDayId: 'day-1',
  plannedDistanceM: 500000,
  traveledDistanceM: 0,
  status: 'planned',
  route: {
    type: 'LineString',
    coordinates: [
      [-86.78, 36.16],
      [-80.84, 35.22],
    ],
  },
})

beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(hasGeminiApiKey).mockReturnValue(true)
  vi.mocked(searchPlaces).mockResolvedValue([
    {
      id: 1,
      name: 'Asheville',
      region: 'North Carolina',
      longitude: -82.55,
      latitude: 35.6,
      timeZone: 'America/New_York',
    },
  ])
  vi.mocked(revisePlan).mockResolvedValue({
    reply: 'First night in Asheville.',
    snapshot: {
      body: { ...body, days: body.days.map((d) => ({ ...d, city: 'Asheville' })) },
      stops: [],
    },
  })
})

it('accepts bounded preferences on creation and keeps older trips valid', () => {
  expect(
    tripCreate.parse({ ...body, clientId: crypto.randomUUID(), autoPlan: true }).routeDetails,
  ).toBe(body.routeDetails)
  expect(details.safeParse({ ...body, routeDetails: undefined }).success).toBe(true)
  expect(details.safeParse({ ...body, routeDetails: 'x'.repeat(4001) }).success).toBe(false)
})

it('uses preferences to locate overnight cities while keeping dates, destination and notes', async () => {
  const planned = await planRouteDetails(body)
  expect(vi.mocked(revisePlan).mock.calls[0][1].body.routeDetails).toBe(body.routeDetails)
  expect(planned.days[0]).toMatchObject({
    city: 'Asheville',
    center: [-82.55, 35.6],
    date: body.days[0].date,
  })
  expect(planned.days[1]).toEqual(body.days[1])
  expect(planned.routeDetails).toBe(body.routeDetails)
  expect(planned.route).toBeUndefined()
})

it('preserves explicit daily waypoints', async () => {
  const explicit = {
    ...body,
    days: [
      { ...body.days[0], city: 'Knoxville', center: [-83.92, 35.96] as [number, number] },
      body.days[1],
    ],
  }
  expect((await planRouteDetails(explicit)).days).toEqual(explicit.days)
  expect(searchPlaces).not.toHaveBeenCalled()
})

it('saves the original route without AI or written preferences', async () => {
  vi.mocked(hasGeminiApiKey).mockReturnValue(false)
  expect(await planRouteDetails(body)).toBe(body)
  vi.mocked(hasGeminiApiKey).mockReturnValue(true)
  const empty = { ...body, routeDetails: undefined }
  expect(await planRouteDetails(empty)).toBe(empty)
  expect(revisePlan).not.toHaveBeenCalled()
})

it('rejects changed dates and unresolvable overnight cities', async () => {
  vi.mocked(searchPlaces).mockResolvedValue([])
  await expect(planRouteDetails(body)).rejects.toThrow('Could not locate')
  vi.mocked(revisePlan).mockResolvedValue({
    reply: '',
    snapshot: { body: { ...body, days: body.days.slice(0, 1) }, stops: [] },
  })
  await expect(planRouteDetails(body)).rejects.toThrow('selected trip dates')
})
