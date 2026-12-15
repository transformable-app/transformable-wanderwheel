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

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

async function send(query: string, signal?: AbortSignal): Promise<Response> {
  return fetch(`https://overpass-api.de/api/interpreter?data=${encodeURIComponent(query)}`, {
    headers: { 'User-Agent': 'TransformableWanderwheel/1.0 (wanderwheel-sync)' },
    signal: signal || AbortSignal.timeout(30_000),
  })
}

export async function queryOverpass(query: string, signal?: AbortSignal): Promise<any[]> {
  let lastError: OverpassError | null = null
  for (let attempt = 0; attempt < 2; attempt++) {
    const gap = lastCallAt + MIN_GAP_MS - Date.now()
    if (gap > 0) await wait(gap)
    lastCallAt = Date.now()
    let res: Response
    try {
      res = await send(query, signal)
    } catch (err) {
      if (signal?.aborted) throw err
      lastError = new OverpassError('Failed to communicate with the Overpass API.')
      continue // Network hiccups are worth one retry.
    }
    if (res.ok) {
      const data = await res.json().catch(() => null)
      if (!data || !Array.isArray(data.elements)) {
        throw new OverpassError('Invalid JSON response from the Overpass API.', 502)
      }
      return data.elements
    }
    lastError = new OverpassError(
      `Overpass API returned status ${res.status}.`,
      res.status,
    )
    // Client errors will not fix themselves; only retry throttling/gateway issues.
    if (![429, 502, 503, 504].includes(res.status)) throw lastError
    const retryAfter = Number(res.headers.get('retry-after'))
    await wait(
      Number.isFinite(retryAfter) && retryAfter > 0
        ? Math.min(15_000, retryAfter * 1000)
        : 3_000,
    )
  }
  throw lastError ?? new OverpassError('Failed to communicate with the Overpass API.')
}