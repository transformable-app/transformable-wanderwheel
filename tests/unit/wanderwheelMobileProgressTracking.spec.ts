import { describe, expect, it } from 'vitest'
import { acceptGPSFix, shouldTrackProgress } from '../../apps/mobile/src/lib/progressTracking'
import { createProgressQueue } from '../../apps/mobile/src/lib/progressQueueCore'

describe('mobile private GPS progress filtering', () => {
  const base = { latitude: 41.88, longitude: -87.63, accuracy: 8, speed: 5, timestamp: 1_000_000 }

  it('counts plausible vehicle movement and rejects walking speed', () => {
    const moving = { ...base, longitude: -87.629, timestamp: base.timestamp + 20_000 }
    expect(acceptGPSFix(base, moving, [])?.distanceM).toBeGreaterThan(0)
    expect(acceptGPSFix(base, { ...moving, speed: 1.2 }, [])).toBeNull()
  })

  it('rejects poor accuracy and long gaps', () => {
    expect(acceptGPSFix(null, { ...base, accuracy: 90 }, [])).toBeNull()
    expect(
      acceptGPSFix(
        base,
        { ...base, longitude: -87.62, timestamp: base.timestamp + 16 * 60_000 },
        [],
      ),
    ).toBeNull()
  })

  it('only tracks when GPS progress is selected, enabled, and unpaused', () => {
    expect(shouldTrackProgress({ mode: 'gps', paused: false, autoUpdateDistance: true })).toBe(true)
    expect(shouldTrackProgress({ mode: 'gps', paused: true, autoUpdateDistance: true })).toBe(false)
    expect(shouldTrackProgress({ mode: 'schedule', paused: false, autoDetectArrivals: true })).toBe(
      false,
    )
  })

  it('only arrives at the active day after two nearby fixes, including repeated centers', () => {
    const days = [
      { id: 'today', center: [-87.63, 41.88] as [number, number] },
      { id: 'later', center: [-87.63, 41.88] as [number, number] },
    ]
    const prev = { ...base, longitude: -87.6308 }
    const current = { ...base, longitude: -87.63, timestamp: base.timestamp + 20_000 }
    expect(acceptGPSFix(prev, current, days, [], 'today')?.arrivedDayId).toBe('today')
    expect(acceptGPSFix(prev, current, days, [], 'later')?.arrivedDayId).toBe('later')
    expect(acceptGPSFix(null, current, days, [], 'today')?.arrivedDayId).toBeUndefined()
  })
})

describe('private progress queue', () => {
  it('persists ordered incremental mutations and monotonically increasing sequence numbers', async () => {
    const values = new Map<string, string>()
    const storage = {
      getItem: async (key: string) => values.get(key) ?? null,
      setItem: async (key: string, value: string) => {
        values.set(key, value)
      },
      removeItem: async (key: string) => {
        values.delete(key)
      },
    }
    let id = 0
    const queue = createProgressQueue(storage, () => `id-${++id}`)
    const one = await queue.append('account', 'trip', 83, '2026-12-28T15:00:00.000Z')
    const two = await queue.append('account', 'trip', 41, '2026-12-28T15:01:00.000Z', 'day-2')
    expect([one.sequence, two.sequence]).toEqual([1, 2])
    expect((await queue.get('account', 'trip')).items.map((item) => item.distanceM)).toEqual([
      83, 41,
    ])
    await queue.acknowledge('account', 'trip', one.clientId)
    const three = await queue.append('account', 'trip', 12, '2026-12-28T15:02:00.000Z')
    expect(three.sequence).toBe(3)
    expect((await queue.get('account', 'trip')).items.map((item) => item.sequence)).toEqual([2, 3])
  })
})
