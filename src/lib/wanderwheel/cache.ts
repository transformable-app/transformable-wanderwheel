import type { BasePayload } from 'payload'

export type CacheKind =
  | 'route'
  | 'places'
  | 'place-detail'
  | 'gemini'
  | 'osm'
  | 'weather'
  | 'ev'
  | 'job'

export async function getCached<T>(payload: BasePayload, cacheKey: string): Promise<T | null> {
  try {
    const result = await payload.find({
      collection: 'wanderwheel-cache' as any,
      where: {
        cacheKey: { equals: cacheKey },
      },
      limit: 1,
      overrideAccess: true,
      pagination: false,
    })
    const doc = result.docs[0] as { payload?: unknown; expiresAt?: string } | undefined
    if (!doc) return null
    if (!doc.expiresAt || !(Date.parse(doc.expiresAt) > Date.now())) {
      return null
    }
    return (doc.payload ?? null) as T | null
  } catch {
    return null
  }
}

export async function setCached(
  payload: BasePayload,
  cacheKey: string,
  kind: CacheKind,
  value: unknown,
  ttlSeconds: number,
): Promise<void> {
  try {
    const expiresAt = new Date(Date.now() + Math.min(30*86400,Math.max(1,ttlSeconds)) * 1000).toISOString()
    const existing = await payload.find({
      collection: 'wanderwheel-cache' as any,
      where: {
        cacheKey: { equals: cacheKey },
      },
      limit: 1,
      overrideAccess: true,
      pagination: false,
    })
    const doc = existing.docs[0] as { id: string } | undefined
    if (doc) {
      await payload.update({
        collection: 'wanderwheel-cache' as any,
        id: doc.id,
        data: {
          kind,
          payload: value,
          expiresAt,
        },
        overrideAccess: true,
      })
    } else {
      await payload.create({
        collection: 'wanderwheel-cache' as any,
        data: {
          cacheKey,
          kind,
          payload: value,
          expiresAt,
        },
        overrideAccess: true,
      })
    }
  } catch {
    payload.logger?.warn?.({msg:'Failed to save Wanderwheel cache entry',kind})
  }
}
