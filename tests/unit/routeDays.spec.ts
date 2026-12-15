import { expect, it } from 'vitest'
import { routeDays } from '@/lib/wanderwheel/routeDays'
import { details } from '@/lib/wanderwheel/schema'

function trip(count: number) {
  return details.parse({
    title: 'Drive',
    origin: 'West',
    originPoint: [-90, 40],
    currentDayId: '0',
    status: 'planned',
    plannedDistanceM: 0,
    traveledDistanceM: 0,
    days: Array.from({ length: count }, (_, i) => ({
      id: String(i),
      city: 'East',
      region: 'IL',
      center: [-86, 40],
      timeZone: 'America/Chicago',
      date: '2099-05-0' + (i + 1),
    })),
    route: {
      type: 'LineString',
      coordinates: [
        [-90, 40],
        [-88, 42],
        [-86, 40],
      ],
    },
  })
}
it('follows bends in the road and preserves the destination', () => {
  const body = trip(2)
  expect(routeDays(body).map((d) => d.center)).toEqual([
    [-89, 41],
    [-87, 41],
  ])
  expect(body.days[1].center).toEqual([-86, 40])
  expect(routeDays(trip(1))[0].center).toEqual([-88, 42])
})
it('distributes the remaining drive after a fixed waypoint', () => {
  const body = trip(3)
  body.days[0].center = [-88, 42]
  expect(routeDays(body).map((d) => d.center)).toEqual([
    [-88, 42],
    [-87.5, 41.5],
    [-86.5, 40.5],
  ])
})
it('estimates the drive without directions and keeps local visits intact', () => {
  const body = trip(2)
  delete body.route
  expect(routeDays(body).map((d) => d.center)).toEqual([
    [-89, 40],
    [-87, 40],
  ])
  body.originPoint = [-86.01, 40]
  expect(routeDays(body)).toEqual(body.days)
})
