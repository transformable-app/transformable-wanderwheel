import { timingSafeEqual } from 'node:crypto'
import config from '@payload-config'
import { getPayload } from 'payload'
import {
  isAllowedWanderwheelProduct,
  resolveRevenueCatEntitlement,
  revenueCatSettings,
  WANDERWHEEL_REVENUECAT_EVENTS,
} from '@/lib/wanderwheel/revenuecat'
import { revenuecatWebhookInput } from '@/lib/wanderwheel/schema'
import type { UserEntitlements } from '@/lib/wanderwheel/pricing'

type BillingUser = {
  id: string | number
  revenuecatId?: string | null
  entitlements?: UserEntitlements | null
}

function secretsMatch(candidate: string | undefined, expected: string): boolean {
  if (!candidate) return false
  const a = Buffer.from(candidate, 'utf8')
  const b = Buffer.from(expected, 'utf8')
  return a.length === b.length && timingSafeEqual(a, b)
}

function sameTimestamp(a: string | null | undefined, b: string | null | undefined): boolean {
  if (!a && !b) return true
  if (!a || !b) return false
  const aMs = Date.parse(a)
  const bMs = Date.parse(b)
  return Number.isFinite(aMs) && Number.isFinite(bMs) && aMs === bMs
}

export async function POST(request: Request) {
  const { secret, key, environment } = revenueCatSettings()
  if (!secret) {
    return new Response(null, { status: 503 })
  }

  const authHeader = request.headers.get('authorization')?.trim()
  if (!secretsMatch(authHeader, `Bearer ${secret}`) && !secretsMatch(authHeader, secret)) {
    return new Response(null, { status: 401 })
  }

  const rawBody = await request.json().catch(() => null)
  const parsed = revenuecatWebhookInput.safeParse(rawBody)
  if (!parsed.success) {
    return Response.json({ error: 'Invalid RevenueCat webhook payload' }, { status: 400 })
  }

  const { event } = parsed.data
  if (event.environment !== environment) {
    return Response.json({ synced: false })
  }

  const eventType = event.type.toUpperCase()
  const allowedEvent = (WANDERWHEEL_REVENUECAT_EVENTS as readonly string[]).includes(eventType)
  const allowedProduct =
    isAllowedWanderwheelProduct(event.product_id ?? '') ||
    (event.new_product_id ? isAllowedWanderwheelProduct(event.new_product_id) : false)
  if (!allowedEvent || !allowedProduct) {
    return Response.json({ synced: false })
  }

  const payload = await getPayload({ config })

  const users = await payload.find({
    collection: 'users',
    where: {
      or: [
        { revenuecatId: { equals: event.app_user_id } },
        ...(/^[a-f0-9]{24}$/i.test(event.app_user_id)
          ? [{ id: { equals: event.app_user_id } }]
          : []),
      ],
    },
    limit: 2,
    depth: 0,
    overrideAccess: true,
  })

  const user = users.docs[0] as BillingUser | undefined
  if (
    !user ||
    users.docs.length !== 1 ||
    (user.revenuecatId && user.revenuecatId !== event.app_user_id)
  ) {
    return Response.json({ synced: false, reason: 'USER_NOT_FOUND' }, { status: 200 })
  }

  if (!key) {
    return new Response(null, { status: 503 })
  }

  // Read current state so retries and out-of-order notifications cannot restore refunded or expired access.
  let next
  try {
    const response = await fetch(
      'https://api.revenuecat.com/v1/subscribers/' + encodeURIComponent(event.app_user_id),
      {
        headers: {
          Authorization: 'Bearer ' + key,
          ...(environment === 'SANDBOX' ? { 'X-Is-Sandbox': 'true' } : {}),
        },
        cache: 'no-store',
        signal: AbortSignal.timeout(10000),
      },
    )
    if (!response.ok) return new Response(null, { status: 503 })
    next = resolveRevenueCatEntitlement(await response.json())
  } catch {
    return new Response(null, { status: 503 })
  }

  const previous = user.entitlements
  if (next.tier === 'free') {
    if (previous?.source !== 'revenuecat' || !previous.tier || previous.tier === 'free') {
      return Response.json({ synced: false })
    }
  } else if (next.tier === 'pro') {
    if (previous?.tier === 'lifetime' && previous.source !== 'revenuecat') {
      return Response.json({ synced: false })
    }
    if (
      previous?.tier === 'pro' &&
      previous.source === 'revenuecat' &&
      sameTimestamp(previous.expiresAt, next.expiresAt) &&
      user.revenuecatId === event.app_user_id
    ) {
      return Response.json({ synced: false })
    }
  } else if (next.tier === 'lifetime') {
    if (
      previous?.tier === 'lifetime' &&
      previous.source === 'revenuecat' &&
      !previous.expiresAt &&
      user.revenuecatId === event.app_user_id
    ) {
      return Response.json({ synced: false })
    }
  }

  await payload.update({
    collection: 'users',
    id: user.id,
    data: {
      revenuecatId: event.app_user_id,
      entitlements: next,
    },
    overrideAccess: true,
  })

  return Response.json({ synced: true, tier: next.tier })
}