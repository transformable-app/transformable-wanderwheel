import AsyncStorage from '@react-native-async-storage/async-storage'

export const CACHE_PREFIX = 'ww_cache:'

export type CacheEntry<T> = {
  value: T
  updatedAt: number
  expiresAt?: number
}

export type KeyValueStorage = {
  getItem: (key: string) => Promise<string | null>
  setItem: (key: string, value: string) => Promise<void>
  removeItem: (key: string) => Promise<void>
  getAllKeys?: () => Promise<readonly string[]>
  multiRemove?: (keys: readonly string[]) => Promise<void>
}

export function createCacheStorage(storage: KeyValueStorage = AsyncStorage) {
  async function get<T>(key: string): Promise<CacheEntry<T> | null> {
    try {
      const raw = await storage.getItem(key)
      if (!raw) return null
      const parsed = JSON.parse(raw) as CacheEntry<T>
      if (!parsed || typeof parsed !== 'object' || typeof parsed.updatedAt !== 'number') {
        await storage.removeItem(key).catch(() => {})
        return null
      }
      return parsed
    } catch {
      await storage.removeItem(key).catch(() => {})
      return null
    }
  }

  async function set<T>(key: string, value: T, ttlMs?: number): Promise<CacheEntry<T>> {
    const now = Date.now()
    const entry: CacheEntry<T> = {
      value,
      updatedAt: now,
      ...(ttlMs !== undefined ? { expiresAt: now + ttlMs } : {}),
    }
    await storage.setItem(key, JSON.stringify(entry))
    return entry
  }

  async function remove(key: string): Promise<void> {
    await storage.removeItem(key)
  }

  async function clearPrefix(prefix: string): Promise<void> {
    if (!storage.getAllKeys) return
    const keys = await storage.getAllKeys()
    const matching = keys.filter((k) => k.startsWith(prefix))
    if (matching.length === 0) return
    if (storage.multiRemove) {
      await storage.multiRemove(matching)
    } else {
      await Promise.all(matching.map((k) => storage.removeItem(k)))
    }
  }

  function isFresh(entry: CacheEntry<unknown>, now = Date.now()): boolean {
    return entry.expiresAt === undefined || entry.expiresAt > now
  }

  return { get, set, remove, clearPrefix, isFresh }
}

export const cacheStorage = createCacheStorage()

export const cacheKeys = {
  serverConfig: (origin: string) => `${CACHE_PREFIX}server_config:${origin}`,
  session: (origin: string) => `${CACHE_PREFIX}session:${origin}`,
  trip: (scope: string) => `${CACHE_PREFIX}trip:${scope}`,
  day: (scope: string, tripId: string, dayId: string) =>
    `${CACHE_PREFIX}day:${scope}:${tripId}:${dayId}`,
  weather: (locationKey: string) => `${CACHE_PREFIX}weather:${locationKey}`,
  queue: (scope: string) => `${CACHE_PREFIX}queue:${scope}`,
}
