import { expect, it } from 'vitest'
import { buildTripDays, plannedDistanceMeters } from '../../apps/mobile/src/lib/buildTripDays'
import { tripCreate } from '../../src/lib/wanderwheel/schema'

it('creates schema-valid mobile days with separate city and region across a year boundary', () => {
  const days = buildTripDays(
    { city: 'Chicago', region: 'Illinois', point: [-87.63, 41.88] },
    Date.parse('2099-12-31'),
    2,
    'America/Chicago',
  )
  const trip = tripCreate.parse({
    clientId: '8a88f4fc-5c41-4c1f-8222-04f479421234',
    autoPlan: true,
    title: 'Milwaukee to Chicago',
    origin: 'Milwaukee, Wisconsin',
    originPoint: [-87.91, 43.04],
    currentDayId: 'day-1',
    plannedDistanceM: plannedDistanceMeters(''),
    traveledDistanceM: 0,
    status: 'planned',
    days,
  })
  expect(trip.days[1]).toMatchObject({
    city: 'Chicago',
    region: 'Illinois',
    date: '2100-01-01',
  })
})

it('requests a route estimate only for blank mileage and preserves positive overrides', () => {
  expect(plannedDistanceMeters('  ')).toBe(0)
  expect(plannedDistanceMeters('12.5')).toBe(20117)
  for (const input of ['0', '-1', 'abc', 'Infinity'])
    expect(plannedDistanceMeters(input)).toBeNull()
})
