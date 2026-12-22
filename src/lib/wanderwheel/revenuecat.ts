import { z } from 'zod'
import { PAID_PLAN_IDS, type PaidPlanId } from './pricing'

export const proEntitlement = 'wanderwheel_pro'

export const wanderwheelWebProducts: Record<PaidPlanId, string> = {
  monthly: 'wanderwheel_monthly_499',
  annual: 'wanderwheel_annual_3999',
  lifetime: 'wanderwheel_lifetime_9999',
}

export type WanderwheelBillingProducts = Record<PaidPlanId, string[]>

export const WANDERWHEEL_REVENUECAT_EVENTS = [
  'INITIAL_PURCHASE',
  'RENEWAL',
  'UNCANCELLATION',
  'CANCELLATION',
  'EXPIRATION',
  'PRODUCT_CHANGE',
  'BILLING_ISSUE',
  'SUBSCRIPTION_EXTENDED',
  'NON_RENEWING_PURCHASE',
  'REFUND_REVERSED',
] as const

const envKeyForProduct: Record<PaidPlanId, { ios: string; android: string }> = {
  monthly: {
    ios: 'REVENUECAT_IOS_MONTHLY_PRODUCT_ID',
    android: 'REVENUECAT_ANDROID_MONTHLY_PRODUCT_ID',
  },
  annual: {
    ios: 'REVENUECAT_IOS_ANNUAL_PRODUCT_ID',
    android: 'REVENUECAT_ANDROID_ANNUAL_PRODUCT_ID',
  },
  lifetime: {
    ios: 'REVENUECAT_IOS_LIFETIME_PRODUCT_ID',
    android: 'REVENUECAT_ANDROID_LIFETIME_PRODUCT_ID',
  },
}

const envKeyForLink: Record<PaidPlanId, string> = {
  monthly: 'REVENUECAT_MONTHLY_PURCHASE_LINK',
  annual: 'REVENUECAT_ANNUAL_PURCHASE_LINK',
  lifetime: 'REVENUECAT_LIFETIME_PURCHASE_LINK',
}

function readEnv(name: string) {
  return process.env[name]?.trim() || process.env[name.toLowerCase()]?.trim()
}

export function isPaidPlanId(value: string | null | undefined): value is PaidPlanId {
  return typeof value === 'string' && (PAID_PLAN_IDS as readonly string[]).includes(value)
}

/** Web billing product plus optional native store product identifiers for one plan. */
export function allowedProductIdsForPlan(plan: PaidPlanId): string[] {
  const ids = [wanderwheelWebProducts[plan]]
  const ios = readEnv(envKeyForProduct[plan].ios)
  const android = readEnv(envKeyForProduct[plan].android)
  if (ios && !ids.includes(ios)) ids.push(ios)
  if (android && !ids.includes(android)) ids.push(android)
  return ids
}

export function allowedWanderwheelProductsByPlan(): WanderwheelBillingProducts {
  return {
    monthly: allowedProductIdsForPlan('monthly'),
    annual: allowedProductIdsForPlan('annual'),
    lifetime: allowedProductIdsForPlan('lifetime'),
  }
}

export function allowedWanderwheelProductIds(): string[] {
  const byPlan = allowedWanderwheelProductsByPlan()
  return [...new Set([...byPlan.monthly, ...byPlan.annual, ...byPlan.lifetime])]
}

export function planForProductId(productId: string): PaidPlanId | null {
  if (!productId) return null
  const byPlan = allowedWanderwheelProductsByPlan()
  for (const plan of PAID_PLAN_IDS) {
    if (byPlan[plan].includes(productId)) return plan
  }
  return null
}

export function isAllowedWanderwheelProduct(productId: string): boolean {
  return planForProductId(productId) !== null
}

export function purchaseURL(link: string | undefined, id: string) {
  const url = URL.parse(link?.trim() ?? '')
  if (!url || url.origin !== 'https://pay.rev.cat' || url.username || url.password || url.hash)
    return null
  // Keep the opaque token intact, including punctuation and URL escapes.
  const prefix = url.pathname.startsWith('/sandbox/') ? '/sandbox/' : '/'
  const token = url.pathname.slice(prefix.length).replace(/\/$/, '')
  if (
    !token ||
    token === 'token' ||
    token === 'sandbox' ||
    token.includes('/') ||
    /%2f|%5c/i.test(token) ||
    !id ||
    id === '.' ||
    id === '..'
  )
    return null
  url.pathname = prefix + token + '/' + encodeURIComponent(id)
  url.searchParams.delete('app_user_id')
  return url.href
}

export function revenueCatSettings(plan?: PaidPlanId) {
  const planLink = plan ? readEnv(envKeyForLink[plan]) : undefined
  return {
    link: planLink || readEnv('REVENUECAT_PURCHASE_LINK'),
    secret: readEnv('REVENUECAT_WEBHOOK_SECRET'),
    key: readEnv('REVENUECAT_SECRET_API_KEY'),
    environment:
      readEnv('REVENUECAT_ENVIRONMENT')?.toUpperCase() === 'SANDBOX' ? 'SANDBOX' : 'PRODUCTION',
  }
}

const customer = z.object({
  subscriber: z.object({
    entitlements: z.record(z.string(), z.unknown()),
  }),
})

export type ResolvedRevenueCatEntitlement = {
  tier: 'free' | 'pro' | 'lifetime'
  source: 'revenuecat'
  expiresAt: string | null
}

export function resolveRevenueCatEntitlement(
  data: unknown,
  now = new Date(),
): ResolvedRevenueCatEntitlement {
  const entitlement = customer.parse(data).subscriber.entitlements[proEntitlement]
  if (entitlement === undefined) {
    return { tier: 'free', source: 'revenuecat', expiresAt: null }
  }
  const grant = z
    .object({ product_identifier: z.string(), expires_date: z.string().nullable() })
    .parse(entitlement)
  const plan = planForProductId(grant.product_identifier)
  if (!plan) {
    return { tier: 'free', source: 'revenuecat', expiresAt: null }
  }
  if (plan === 'lifetime') {
    return grant.expires_date === null
      ? { tier: 'lifetime', source: 'revenuecat', expiresAt: null }
      : { tier: 'free', source: 'revenuecat', expiresAt: null }
  }
  if (typeof grant.expires_date !== 'string') {
    return { tier: 'free', source: 'revenuecat', expiresAt: null }
  }
  const expiresMs = Date.parse(grant.expires_date)
  if (!Number.isFinite(expiresMs) || expiresMs <= now.getTime()) {
    return { tier: 'free', source: 'revenuecat', expiresAt: null }
  }
  return {
    tier: 'pro',
    source: 'revenuecat',
    expiresAt: new Date(expiresMs).toISOString(),
  }
}