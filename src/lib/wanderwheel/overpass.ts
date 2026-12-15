import { setTimeout as wait } from 'node:timers/promises'

// Shared Overpass API client for OSM ingestion jobs. The public instance rate
// limits bursts, so calls are paced and throttled responses retried once.

const MIN_GAP_MS = 900
let lastCallAt = 0

export class OverpassError extends Error {
  constructor(
    message: string,
    public status = 503,
  ) {
    super(message)
  }
}

const hosts = ['overpass-api.de', 'overpass.private.coffee']
async function send(host: string, query: string, signal: AbortSignal): Promise<Response> {
  return fetch(`https://${host}/api/interpreter?data=${encodeURIComponent(query)}`, {
    headers: { 'User-Agent': 'TransformableWanderwheel/1.0 (wanderwheel-sync)' },
    signal,
  })
}

export async function queryOverpass(query: string, signal?: AbortSignal): Promise<any[]> {
  const deadline = AbortSignal.timeout(12000)
  signal = signal ? AbortSignal.any([signal, deadline]) : deadline
  let lastError: OverpassError | null = null
  for (let attempt = 0; attempt < 2; attempt++) {
    signal.throwIfAborted()
    const gap = lastCallAt + MIN_GAP_MS - Date.now()
    if (gap > 0) await wait(gap, undefined, { signal })
    lastCallAt = Date.now()
    let res: Response
    try {
      res = await send(hosts[attempt], query, AbortSignal.any([signal, AbortSignal.timeout(5500)]))
    } catch (err) {
      if (signal?.aborted) throw err
      lastError = new OverpassError('Failed to communicate with the Overpass API.')
      continue // Network hiccups are worth one retry.
    }
    if (res.ok) {
      const data = await res.json().catch(() => null)
      if (!Array.isArray(data?.elements) || data.remark) {
        lastError = new OverpassError('Incomplete response from the Overpass API.', 502)
        continue
      }
      return data.elements
    }
    lastError = new OverpassError(`Overpass API returned status ${res.status}.`, res.status)
    // Client errors will not fix themselves; only retry throttling/gateway issues.
    if (![429, 502, 503, 504].includes(res.status)) throw lastError
    if (attempt === 1) break
    const retryAfter = Number(res.headers.get('retry-after'))
    await wait(
      Number.isFinite(retryAfter) && retryAfter > 0 ? Math.min(15_000, retryAfter * 1000) : 900,
      undefined,
      { signal },
    )
  }
  throw lastError ?? new OverpassError('Failed to communicate with the Overpass API.')
}
