import { MobileError } from '@web/lib/wanderwheel/client'
import { cacheKeys, cacheStorage, createCacheStorage, type KeyValueStorage } from './cacheStorage'
import { isTransientError } from './network'

export type QueuedMutation =
  | {
      id: string
      kind: 'location_sample'
      tripId: string
      shareId?: string | null
      payload: { point: [number, number]; observedAt: string }
      createdAt: number
      attempts: number
      lastError?: string
    }
  | {
      id: string
      kind: 'stop_checkin'
      tripId: string
      stopId: string
      revision: number
      payload: {
        visitedAt: string
        soundtrack?: {
          title: string
          artist?: string
          album?: string
          source: 'apple_music' | 'jellyfin' | 'spotify'
        }
      }
      createdAt: number
      attempts: number
      lastError?: string
    }
  | {
      id: string
      kind: 'stop_create'
      tripId: string
      payload: Record<string, unknown>
      createdAt: number
      attempts: number
      lastError?: string
    }
  | {
      id: string
      kind: 'generic_trip_action'
      tripId: string
      payload: Record<string, unknown>
      createdAt: number
      attempts: number
      lastError?: string
    }

type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never
export type NewQueuedMutation = DistributiveOmit<QueuedMutation, 'id' | 'createdAt' | 'attempts'>

const MAX_QUEUE_LENGTH = 200

type Listener = (scope: string, count: number) => void

export function createOfflineQueue(storage?: KeyValueStorage) {
  const store = storage ? createCacheStorage(storage) : cacheStorage
  const listeners = new Set<Listener>()

  function notify(scope: string, count: number) {
    for (const listener of listeners) {
      listener(scope, count)
    }
  }

  function subscribe(listener: Listener): () => void {
    listeners.add(listener)
    return () => listeners.delete(listener)
  }

  async function getAll(scope: string): Promise<QueuedMutation[]> {
    const entry = await store.get<QueuedMutation[]>(cacheKeys.queue(scope))
    return Array.isArray(entry?.value) ? entry.value : []
  }

  async function save(scope: string, items: QueuedMutation[]): Promise<void> {
    if (items.length === 0) {
      await store.remove(cacheKeys.queue(scope))
    } else {
      await store.set(cacheKeys.queue(scope), items)
    }
    notify(scope, items.length)
  }

  async function enqueue(
    scope: string,
    mutation: NewQueuedMutation,
  ): Promise<QueuedMutation> {
    const items = await getAll(scope)
    const item = {
      ...mutation,
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      createdAt: Date.now(),
      attempts: 0,
    } as QueuedMutation

    const next = [...items, item]
    // Cap queue size by dropping oldest location_sample first, then oldest overall
    while (next.length > MAX_QUEUE_LENGTH) {
      const sampleIdx = next.findIndex((m) => m.kind === 'location_sample')
      next.splice(sampleIdx >= 0 ? sampleIdx : 0, 1)
    }

    await save(scope, next)
    return item
  }

  async function flush(
    scope: string,
    executor: (item: QueuedMutation) => Promise<void>,
  ): Promise<{ processed: number; remaining: number; dropped: number }> {
    const items = await getAll(scope)
    if (items.length === 0) {
      return { processed: 0, remaining: 0, dropped: 0 }
    }

    let processed = 0
    let dropped = 0
    const remaining: QueuedMutation[] = []

    for (let i = 0; i < items.length; i++) {
      const item = items[i]
      try {
        await executor(item)
        processed++
      } catch (err) {
        if (isTransientError(err)) {
          // Still offline or server error: keep this and all subsequent items in order
          const updated: QueuedMutation = {
            ...item,
            attempts: item.attempts + 1,
            lastError: err instanceof Error ? err.message : 'Transient error',
          }
          remaining.push(updated, ...items.slice(i + 1))
          break
        }
        // Permanent 4xx error (not 429): drop so it doesn't block the queue
        if (err instanceof MobileError && err.status >= 400 && err.status < 500 && err.status !== 429) {
          dropped++
          continue
        }
        // Unknown error: keep for retry and stop
        remaining.push({
          ...item,
          attempts: item.attempts + 1,
          lastError: err instanceof Error ? err.message : 'Unknown error',
        }, ...items.slice(i + 1))
        break
      }
    }

    await save(scope, remaining)
    return { processed, remaining: remaining.length, dropped }
  }

  async function clear(scope: string): Promise<void> {
    await save(scope, [])
  }

  return { getAll, enqueue, flush, clear, subscribe }
}

export const offlineQueue = createOfflineQueue()
