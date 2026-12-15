import { afterEach, describe, expect, it, vi } from 'vitest'
import type { BasePayload } from 'payload'
import { refineDayCenters } from '@/lib/wanderwheel/routeDays'

const payload = { find: vi.fn(async () => ({ docs: [] })) } as unknown as BasePayload

const explicit = {
  id: 'day-1',
  date: '2026-06-16',
  city: 'Madison',
  region: 'WI',
  timeZone: 'America/Chicago',
  center: [-89.4, 43.07] as [number, number],
}
const sampled = { ...explicit, id: 'day-2', city: 'Day 2 en route to Tacoma' }

afterEach(() => {
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})

describe('refineDayCenters', () => {
  it('snaps sampled midpoints to prominent nearby attractions', async () => {
    vi.stubEnv('GOOGLE_MAPS_API_KEY', 'test-key')
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input instanceof URL ? input : input)
      expect(url).toContain('places.googleapis.com')
      return Response.json({
        places: [
          {
            id: 'park-1',
            displayName: { text: 'Small Neighborhood Park' },
            location: { latitude: 43.1, longitude: -89.5 },
            rating: 3.9,
            types: ['park'],
          },
          {
            id: 'park-2',
            displayName: { text: 'Yellowstone-like National Park' },
            location: { latitude: 43.0, longitude: -89.3 },
            rating: 4.8,
            types: ['park', 'tourist_attraction', 'point_of_interest'],
          },
        ],
      })
    })
    const refined = await refineDayCenters([explicit, sampled], [explicit, explicit], payload)
    expect(refined[0]).toBe(explicit) // Explicit cities are never moved.
    expect(fetchSpy).toHaveBeenCalledTimes(1)
    expect(refined[1].center).toEqual([-89.3, 43.0])
    expect(refined[1].viaName).toBe('Yellowstone-like National Park')
    expect(refined[1].city).toBe(sampled.city)
  })

  it('keeps the sampled midpoint when nothing notable is nearby or lookup fails', async () => {
    vi.stubEnv('GOOGLE_MAPS_API_KEY', 'test-key')
    vi.spyOn(globalThis, 'fetch').mockImplementation(async () => Response.json({ places: [] }))
    const refined = await refineDayCenters([sampled], [explicit], payload)
    expect(refined[0]).toBe(sampled)

    vi.restoreAllMocks()
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('offline'))
    const failed = await refineDayCenters([sampled], [explicit], payload)
    expect(failed[0]).toBe(sampled)
  })

  it('is a no-op without a Places API key', async () => {
    vi.stubEnv('GOOGLE_MAPS_API_KEY', '')
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
    const refined = await refineDayCenters([sampled], [explicit], payload)
    expect(refined[0]).toBe(sampled)
    expect(fetchSpy).not.toHaveBeenCalled()
  })
})