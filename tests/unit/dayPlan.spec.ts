import { expect, it } from 'vitest'
import { planDay } from '@/lib/wanderwheel/dayPlan'
import { localDate } from '@/lib/wanderwheel/schema'

const day = {
  id: 'first',
  date: '2026-06-16',
  city: 'Chicago',
  region: 'IL',
  timeZone: 'America/Chicago',
  center: [-87.63, 41.89] as [number, number],
}

it('leaves an open ride and a city visit without inventing a trail or event', () => {
  const plan = planDay(day, [], new Set())
  expect(plan.map((p) => p.name)).toEqual(['Explore Chicago', 'Bike ride in Chicago'])
  expect(plan.every((p) => !p.discoveryId && !p.visitedAt)).toBe(true)
  expect(plan[1].point).toBeUndefined()
})

it('keeps a scenic stop and a separate overnight stay', () => {
  const plan = planDay(
    day,
    [
      { id: 'a'.repeat(24), kind: 'stop', title: 'Scenic Overlook', point: [-87.63, 41.9] },
      { id: 'b'.repeat(24), kind: 'camp', title: 'River Campground', point: [-87.5, 41.8] },
    ],
    new Set(),
  )
  expect(plan.find((p) => p.kind === 'stop')?.name).toBe('Scenic Overlook')
  const visit = plan.find((p) => p.kind === 'camp')
  expect(visit?.name).toBe('River Campground')
  expect(visit?.discoveryId).toBe('b'.repeat(24))
  // The overnight anchor lands in the evening, on the day's local date.
  expect(localDate(visit!.scheduledAt!, day.timeZone)).toBe(day.date)
  expect(Number(visit!.scheduledAt!.slice(11, 13))).toBeGreaterThanOrEqual(15)
})

it('ranks paved trails above closer dirt routes', () => {
  const plan = planDay(
    day,
    [
      {
        id: 'a'.repeat(24),
        kind: 'trail',
        title: 'Dirt Loop',
        point: [-87.6, 41.89],
        surface: 'dirt',
      },
      {
        id: 'b'.repeat(24),
        kind: 'trail',
        title: 'Paved Greenway',
        point: [-87.75, 41.95],
        surface: 'paved',
      },
    ],
    new Set(),
  )
  const ride = plan.find((p) => p.kind === 'trail')
  expect(ride?.name).toBe('Paved Greenway')
  expect(ride?.discoveryId).toBe('b'.repeat(24))
})

it('reserves an event by the ride and moves the ride to avoid a time conflict', () => {
  const point: [number, number] = [-87.39, 41.89]
  const event = { kind: 'event' as const, startsAt: '2026-06-16T18:00:00Z', point }
  const plan = planDay(
    day,
    [
      { id: 'a'.repeat(24), kind: 'trail', title: 'River trail', point },
      { ...event, id: 'b'.repeat(24), title: 'Local fair' },
      { ...event, id: 'c'.repeat(24), title: 'Too far', point: [-88, 41.89] },
      { ...event, id: 'd'.repeat(24), title: 'Tomorrow', startsAt: '2026-06-17T13:00:00Z' },
    ],
    new Set(),
  )
  expect(plan.map((p) => p.name)).toEqual(['Explore Chicago', 'River trail', 'Local fair'])
  expect(plan[2].scheduledAt).toBe('2026-06-16T18:00:00.000Z')
  expect(plan.every((p) => localDate(p.scheduledAt!, day.timeZone) === day.date)).toBe(true)
  expect(
    Date.parse(plan[2].scheduledAt!) - Date.parse(plan[1].scheduledAt!),
  ).toBeGreaterThanOrEqual(90 * 60000)
})

it('includes fuel alongside a landmark and uses a gravel trail beyond 25 km', () => {
  const plan = planDay(
    { ...day, viaName: 'Lakefront Park' },
    [
      { id: 'a'.repeat(24), kind: 'stop', title: 'Gas · Main Street', point: day.center },
      {
        id: 'b'.repeat(24),
        kind: 'trail',
        title: 'Footpath',
        point: day.center,
        trailTags: ['hike'],
      },
      {
        id: 'c'.repeat(24),
        kind: 'trail',
        title: 'Gravel Greenway',
        point: [-88.03, 41.89],
        surface: 'gravel',
      },
    ],
    new Set(),
  )
  expect(plan.map((p) => p.name)).toEqual([
    'Lakefront Park',
    'Gas · Main Street',
    'Gravel Greenway',
  ])
})

it('keeps generated lodging and makes room for a fixed evening event', () => {
  const stay = {
    kind: 'camp' as const,
    dayId: day.id,
    name: 'River Inn',
    point: day.center,
    scheduledAt: '2026-06-16T23:00:00.000Z',
  }
  const event = {
    id: '1'.repeat(24),
    kind: 'event' as const,
    title: 'Music',
    point: day.center,
    startsAt: '2026-06-17T00:00:00Z',
  }
  const plan = planDay(day, [event], new Set(), [], [], stay)
  expect(plan.find((p) => p.kind === 'camp')).toMatchObject({
    name: 'River Inn',
    scheduledAt: '2026-06-16T21:30:00.000Z',
  })
  expect(plan.find((p) => p.kind === 'event')?.name).toBe('Music')
  expect(planDay(day, [event], new Set(), [], [stay]).some((p) => p.kind === 'event')).toBe(false)
})
