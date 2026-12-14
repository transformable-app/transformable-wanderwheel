import type { Endpoint, PayloadRequest } from 'payload'

import {
  createDittofeedMessageId,
  type DittofeedPageEvent,
  type DittofeedTrackEvent,
  sendDittofeedBatch,
} from '@/utilities/dittofeed'

type TrackingRequestBody = {
  anonymousId?: unknown
  context?: unknown
  event?: unknown
  name?: unknown
  path?: unknown
  properties?: unknown
  referrer?: unknown
  search?: unknown
  title?: unknown
  url?: unknown
  userId?: unknown
}

const getRequestBody = async (req: PayloadRequest): Promise<TrackingRequestBody> => {
  try {
    if (!req.json) return {}

    const body = await req.json()
    return body && typeof body === 'object' ? (body as TrackingRequestBody) : {}
  } catch {
    return {}
  }
}

const getString = (value: unknown): string | undefined =>
  typeof value === 'string' && value.trim() ? value.trim() : undefined

const getRecord = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {}

const getIdentity = (
  body: TrackingRequestBody,
): Pick<DittofeedTrackEvent, 'anonymousId' | 'userId'> => {
  const userId = getString(body.userId)
  const anonymousId = getString(body.anonymousId)

  return {
    ...(anonymousId ? { anonymousId } : {}),
    ...(userId ? { userId } : {}),
  }
}

const dittofeedPageEndpoint: Endpoint = {
  path: '/dittofeed/page',
  method: 'post',
  handler: async (req) => {
    const body = await getRequestBody(req)
    const properties = getRecord(body.properties)
    const url = getString(body.url)
    const path = getString(body.path)
    const search = getString(body.search)
    const title = getString(body.title)
    const referrer = getString(body.referrer)

    const event: DittofeedPageEvent = {
      ...getIdentity(body),
      context: getRecord(body.context),
      messageId: createDittofeedMessageId(),
      name: getString(body.name) || title || path || 'Page Viewed',
      properties: {
        ...properties,
        ...(path ? { path } : {}),
        ...(referrer ? { referrer } : {}),
        ...(search ? { search } : {}),
        ...(title ? { title } : {}),
        ...(url ? { url } : {}),
      },
      type: 'page',
    }

    const result = await sendDittofeedBatch([event])

    return Response.json(
      { ok: result.ok, skipped: result.skipped ?? false },
      { status: result.ok ? 200 : 502 },
    )
  },
}

const dittofeedTrackEndpoint: Endpoint = {
  path: '/dittofeed/track',
  method: 'post',
  handler: async (req) => {
    const body = await getRequestBody(req)
    const eventName = getString(body.event)

    if (!eventName) {
      return Response.json({ error: 'Missing event.' }, { status: 400 })
    }

    const event: DittofeedTrackEvent = {
      ...getIdentity(body),
      context: getRecord(body.context),
      event: eventName,
      messageId: createDittofeedMessageId(),
      properties: getRecord(body.properties),
      type: 'track',
    }

    const result = await sendDittofeedBatch([event])

    return Response.json(
      { ok: result.ok, skipped: result.skipped ?? false },
      { status: result.ok ? 200 : 502 },
    )
  },
}

export const dittofeedEndpoints: Endpoint[] = [dittofeedPageEndpoint, dittofeedTrackEndpoint]
