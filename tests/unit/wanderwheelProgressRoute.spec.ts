import { describe, expect, it } from 'vitest'
import { progressRoute } from '../../apps/mobile/src/lib/progressRoute'

describe('mobile trip progress map', () => {
  const points = [0, 1, 1, 10].map((longitude) => ({ latitude: 0, longitude }))

  it('uses distance, skipping repeated coordinates and interpolating a partial leg', () => {
    expect(progressRoute(points, 0.5)).toEqual([
      ...points.slice(0, 3),
      { latitude: 0, longitude: 5 },
    ])
    expect(points.at(-1)?.longitude).toBe(10)
  })

  it('keeps the van at the origin before departure and caps detours at the destination', () => {
    expect(progressRoute(points, 0)).toEqual([points[0]])
    expect(progressRoute(points, 1.4)).toEqual(points)
    expect(progressRoute([], 0.5)).toEqual([])
  })
})
