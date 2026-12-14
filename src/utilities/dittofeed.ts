type DittofeedEventType = 'identify' | 'page' | 'track'

type DittofeedBaseEvent = {
  anonymousId?: string
  context?: Record<string, unknown>
  messageId?: string
  timestamp?: string
  type: DittofeedEventType
  userId?: string
}

export type DittofeedIdentifyEvent = DittofeedBaseEvent & {
  traits?: Record<string, unknown>
  type: 'identify'
}

export type DittofeedPageEvent = DittofeedBaseEvent & {
  category?: string
  name?: string
  properties?: Record<string, unknown>
  type: 'page'
}

export type DittofeedTrackEvent = DittofeedBaseEvent & {
  event: string
  properties?: Record<string, unknown>
  type: 'track'
}

export type DittofeedBatchEvent =
  | DittofeedIdentifyEvent
  | DittofeedPageEvent
  | DittofeedTrackEvent

type DittofeedResponse = {
  ok: boolean
  skipped?: boolean
  status?: number
}

const DEFAULT_API_BASE_URL = 'https://app.dittofeed.com'

const trimTrailingSlash = (value: string): string => value.replace(/\/+$/, '')

const getDittofeedHeaders = (): HeadersInit | null => {
  const writeKey = process.env.DITTOFEED_WRITE_KEY
  const authHeader = process.env.DITTOFEED_AUTH_HEADER

  if (!writeKey && !authHeader) {
    return null
  }

  return {
    ...(authHeader ? { authorization: authHeader } : {}),
    ...(writeKey ? { PublicWriteKey: writeKey } : {}),
    'Content-Type': 'application/json',
  }
}

export const isDittofeedEnabled = (): boolean => process.env.DITTOFEED_ENABLED === 'true'

export const createDittofeedMessageId = (): string => crypto.randomUUID()

export const sendDittofeedBatch = async (
  batch: DittofeedBatchEvent[],
): Promise<DittofeedResponse> => {
  if (!isDittofeedEnabled() || batch.length === 0) {
    return { ok: true, skipped: true }
  }

  const headers = getDittofeedHeaders()

  if (!headers) {
    console.warn('Dittofeed is enabled but no DITTOFEED_WRITE_KEY or DITTOFEED_AUTH_HEADER is set.')
    return { ok: false, skipped: true }
  }

  const baseUrl = trimTrailingSlash(process.env.DITTOFEED_API_BASE_URL || DEFAULT_API_BASE_URL)
  const response = await fetch(`${baseUrl}/api/public/apps/batch`, {
    body: JSON.stringify({ batch }),
    headers,
    method: 'POST',
  })

  if (!response.ok) {
    const body = await response.text().catch(() => '')
    console.warn(`Dittofeed batch request failed with ${response.status}. ${body}`)
  }

  return {
    ok: response.ok,
    status: response.status,
  }
}
