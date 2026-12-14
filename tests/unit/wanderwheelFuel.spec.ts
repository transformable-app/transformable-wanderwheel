import { describe, expect, it } from 'vitest'
import { computeRefuelTargets, haversineM, samplePolylineAtDistances } from '@/lib/wanderwheel/fuel'
import { decodePolyline, encodePolyline } from '@/lib/wanderwheel/directions'

describe('Wanderwheel Fuel & Polyline Utilities', () => {
  it('calculates Haversine distance with reasonable geographical accuracy', () => {
    // Philadelphia: [-75.1652, 39.9526], Chicago: [-87.6298, 41.8781]
    const distM = haversineM([-75.1652, 39.9526], [-87.6298, 41.8781])
    // Approx 1,070 km (665 miles)
    expect(distM).toBeGreaterThan(1_050_000)
    expect(distM).toBeLessThan(1_100_000)
  })

  it('samples coordinates along a multi-point polyline accurately', () => {
    const coords: [number, number][] = [
      [0, 0],
      [0, 1], // ~111 km
      [0, 2], // ~111 km
    ]
    const totalDist = haversineM([0, 0], [0, 1]) + haversineM([0, 1], [0, 2])
    const halfDist = Math.round(totalDist / 2)

    const sampled = samplePolylineAtDistances(coords, [0, halfDist, totalDist])
    expect(sampled.sampledPoints).toHaveLength(3)
    expect(sampled.sampledPoints[0].point).toEqual([0, 0])
    expect(sampled.sampledPoints[1].point[0]).toBe(0)
    expect(sampled.sampledPoints[1].point[1]).toBeCloseTo(1, 1)
    expect(sampled.sampledPoints[2].point).toEqual([0, 2])
  })

  it('computes refuel targets along a 1000-mile route based on tank range and reserve', () => {
    // Construct a route of ~1600 km (~1000 miles)
    // 1 deg lat is ~111 km. 15 degrees is ~1665 km.
    const coords: [number, number][] = [
      [-80, 25],
      [-80, 40],
    ]
    // 350 mile range = ~563 km
    // 25% reserve -> alert when 25% remains (after 75% tank use = ~422 km)
    const result = computeRefuelTargets({
      coordinates: coords,
      tankRangeM: 563_270,
      reserveFraction: 0.25,
      startingFuelFraction: 1.0,
    })

    expect(result.totalDistanceM).toBeGreaterThan(1_600_000)
    // Should have ~3-4 refuel targets before reaching final 16 km destination buffer
    expect(result.targets.length).toBeGreaterThanOrEqual(3)
    expect(result.targets[0].targetDistanceM).toBeCloseTo(563_270 * 0.75, -3)
    expect(result.targets[0].projectedTankFraction).toBe(0.25)
  })

  it('computes earlier refuel target when starting with low fuel', () => {
    const coords: [number, number][] = [
      [-80, 25],
      [-80, 40],
    ]
    const fullTank = computeRefuelTargets({
      coordinates: coords,
      tankRangeM: 500_000,
      reserveFraction: 0.25,
      startingFuelFraction: 1.0,
    })
    const lowTank = computeRefuelTargets({
      coordinates: coords,
      tankRangeM: 500_000,
      reserveFraction: 0.25,
      startingFuelFraction: 0.4, // only 40% fuel to start
    })

    expect(lowTank.targets[0].targetDistanceM).toBeLessThan(fullTank.targets[0].targetDistanceM)
  })

  it('returns no refuel targets for short trips within starting fuel range', () => {
    // 20 km trip
    const coords: [number, number][] = [
      [-75.16, 39.95],
      [-75.16, 40.13],
    ]
    const result = computeRefuelTargets({
      coordinates: coords,
      tankRangeM: 500_000,
      reserveFraction: 0.25,
      startingFuelFraction: 1.0,
    })

    expect(result.targets).toHaveLength(0)
  })

  it('roundtrips polyline encoding and decoding', () => {
    const originalPoints: [number, number][] = [
      [-120.2, 38.5],
      [-120.95, 40.7],
      [-126.453, 43.252],
    ]
    const encoded = encodePolyline(originalPoints)
    const decoded = decodePolyline(encoded)

    expect(decoded).toEqual(originalPoints)
  })
})
