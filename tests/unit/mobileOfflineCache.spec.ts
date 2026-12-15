import { act, renderHook } from '@testing-library/react'
import * as React from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('@react-native-async-storage/async-storage', () => ({
  default: {
    getItem: vi.fn(async () => null),
    setItem: vi.fn(async () => {}),
    removeItem: vi.fn(async () => {}),
    getAllKeys: vi.fn(async () => []),
    multiRemove: vi.fn(async () => {}),
  },
}))

import { createCacheStorage, type KeyValueStorage } from '../../apps/mobile/src/cache/cacheStorage'
import { isNetworkError, isTransientError } from '../../apps/mobile/src/cache/network'
import { createOfflineQueue } from '../../apps/mobile/src/cache/offlineQueue'
import { MobileError } from '@/lib/wanderwheel/client'
import { createUseWeather, type CachedWeather, type WeatherStorage } from '@/lib/wanderwheel/createUseWeather'

function createMemoryStorage(): KeyValueStorage {
  const map = new Map<string, string>()
  return {
    getItem: async (k) => map.get(k) ?? null,
    setItem: async (k, v) => {
      map.set(k, v)
    },
    removeItem: async (k) => {
      map.delete(k)
    },
    getAllKeys: async () => Array.from(map.keys()),
    multiRemove: async (keys) => {
      for (const k of keys) map.delete(k)
    },
  }
}

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('createCacheStorage', () => {
  it('stores and retrieves typed values with TTL freshness', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-06-15T12:00:00Z'))

    const mem = createMemoryStorage()
    const cache = createCacheStorage(mem)

    await cache.set('k1', { title: 'Coast to Coast' }, 5_000)
    const entry = await cache.get<{ title: string }>('k1')
    expect(entry?.value).toEqual({ title: 'Coast to Coast' })
    expect(cache.isFresh(entry!)).toBe(true)

    vi.advanceTimersByTime(6_000)
    expect(cache.isFresh(entry!)).toBe(false)
  })

  it('returns null and removes corrupt JSON entries', async () => {
    const mem = createMemoryStorage()
    await mem.setItem('bad', '{not valid json')
    const cache = createCacheStorage(mem)

    expect(await cache.get('bad')).toBeNull()
    expect(await mem.getItem('bad')).toBeNull()
  })

  it('clears only keys matching a prefix', async () => {
    const mem = createMemoryStorage()
    const cache = createCacheStorage(mem)

    await cache.set('ww_cache:trip:a', { id: 1 })
    await cache.set('ww_cache:day:a:1', { id: 2 })
    await cache.set('ww_cache:server_config:local', { apiVersion: '1' })

    await cache.clearPrefix('ww_cache:trip:')
    expect(await cache.get('ww_cache:trip:a')).toBeNull()
    expect(await cache.get('ww_cache:day:a:1')).not.toBeNull()
    expect(await cache.get('ww_cache:server_config:local')).not.toBeNull()
  })
})

describe('network error classification', () => {
  it('distinguishes transient network/5xx errors from 4xx and AbortError', () => {
    expect(isNetworkError(new TypeError('Network request failed'))).toBe(true)
    expect(isTransientError(new TypeError('Network request failed'))).toBe(true)

    const abortErr = new Error('Aborted')
    abortErr.name = 'AbortError'
    expect(isNetworkError(abortErr)).toBe(false)
    expect(isTransientError(abortErr)).toBe(false)

    expect(isNetworkError(new MobileError(401, 'UNAUTHORIZED'))).toBe(false)
    expect(isTransientError(new MobileError(401, 'UNAUTHORIZED'))).toBe(false)

    expect(isNetworkError(new MobileError(503, 'UNAVAILABLE'))).toBe(false)
    expect(isTransientError(new MobileError(503, 'UNAVAILABLE'))).toBe(true)
  })
})

describe('createOfflineQueue', () => {
  it('enqueues FIFO, notifies subscribers, and flushes on reconnect', async () => {
    const mem = createMemoryStorage()
    const queue = createOfflineQueue(mem)
    const counts: number[] = []
    const unsub = queue.subscribe((scope, count) => {
      if (scope === 'u1') counts.push(count)
    })

    await queue.enqueue('u1', {
      kind: 'location_sample',
      tripId: 't1',
      shareId: 's1',
      payload: { point: [-75.1, 39.9], observedAt: '2026-06-15T12:00:00Z' },
    })
    await queue.enqueue('u1', {
      kind: 'location_sample',
      tripId: 't1',
      shareId: 's1',
      payload: { point: [-75.2, 39.95], observedAt: '2026-06-15T12:01:00Z' },
    })

    expect(counts).toEqual([1, 2])

    const sent: number[] = []
    const res = await queue.flush('u1', async (item) => {
      if (item.kind === 'location_sample') sent.push(item.payload.point[0])
    })

    expect(res).toEqual({ processed: 2, remaining: 0, dropped: 0 })
    expect(sent).toEqual([-75.1, -75.2])
    expect(await queue.getAll('u1')).toEqual([])
    expect(counts).toEqual([1, 2, 0])
    unsub()
  })

  it('halts flush on transient error and drops permanent 4xx errors', async () => {
    const mem = createMemoryStorage()
    const queue = createOfflineQueue(mem)

    await queue.enqueue('u1', {
      kind: 'location_sample',
      tripId: 't1',
      shareId: 's1',
      payload: { point: [-75.1, 39.9], observedAt: '2026-06-15T12:00:00Z' },
    })
    await queue.enqueue('u1', {
      kind: 'location_sample',
      tripId: 't1',
      shareId: 's1',
      payload: { point: [-75.2, 39.95], observedAt: '2026-06-15T12:01:00Z' },
    })

    // First item fails with 400 (dropped), second fails with network error (kept)
    let call = 0
    const res1 = await queue.flush('u1', async () => {
      call++
      if (call === 1) throw new MobileError(400, 'BAD_REQUEST')
      throw new TypeError('Network request failed')
    })

    expect(res1).toEqual({ processed: 0, remaining: 1, dropped: 1 })
    const remaining = await queue.getAll('u1')
    expect(remaining).toHaveLength(1)
    expect(remaining[0].attempts).toBe(1)
  })
})

describe('createUseWeather offline persistence', () => {
  it('hydrates from persistent storage and retains stale weather when offline', async () => {
    const store = new Map<string, CachedWeather>([
      [
        'latitude=39.950&longitude=-75.170',
        {
          key: 'latitude=39.950&longitude=-75.170',
          kind: 'clear',
          night: false,
          temp: 74,
          expires: Date.now() - 60_000, // expired 1 minute ago
        },
      ],
    ])

    const storage: WeatherStorage = {
      get: async (k) => store.get(k) ?? null,
      set: async (k, v) => {
        store.set(k, v)
      },
    }

    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new TypeError('Network request failed')
      }),
    )

    const useWeather = createUseWeather(React, storage)
    const { result, unmount } = renderHook(() => useWeather([-75.17, 39.95]))

    await act(async () => {
      await Promise.resolve()
      await Promise.resolve()
    })

    expect(result.current.weather).toMatchObject({ kind: 'clear', temp: 74 })
    expect(result.current.isStale).toBe(true)
    unmount()
  })
})
