export const FREE_MAX_TRIPS = 1
export const FREE_LIFETIME_TRIPS = 5
export const FREE_AI_PROMPTS = 5

export type EntitlementTier = 'free' | 'pro' | 'lifetime'

export type EntitlementSource = 'revenuecat' | 'stripe' | 'manual'

export type UserEntitlements = {
  tier?: EntitlementTier | null
  expiresAt?: string | null
  source?: EntitlementSource | null
}

export type PaidPlanId = 'monthly' | 'annual' | 'lifetime'

export const PAID_PLAN_IDS: readonly PaidPlanId[] = ['monthly', 'annual', 'lifetime'] as const

export type PricingPlan = {
  id: 'free' | PaidPlanId
  name: string
  priceLabel: string
  cadenceLabel: string
  highlight?: boolean
  badge?: string
  summary: string
  features: string[]
}

export const PRICING_PLANS: PricingPlan[] = [
  {
    id: 'free',
    name: 'Free',
    priceLabel: '$0',
    cadenceLabel: 'forever',
    summary: 'Plan your first trip for free and follow trips shared with you.',
    features: [
      '1 owned multi-day trip with route map & journal',
      'Unlimited shared trips as a viewer or editor',
      '5 AI planning prompts',
      'Stops, rides, logbook & trip photo viewing',
      'No credit card required',
    ],
  },
  {
    id: 'monthly',
    name: 'Monthly',
    priceLabel: '$4.99',
    cadenceLabel: 'per month',
    summary: 'Flexible month-to-month access for trip season.',
    features: [
      'Unlimited multi-day trips and routes',
      'AI itinerary planning, route chat & briefings',
      'Photo and video uploads for stops and rides',
      'Fuel and EV charging stop projections',
      'Web, iOS, and Android offline sync',
    ],
  },
  {
    id: 'annual',
    name: 'Annual',
    priceLabel: '$39.99',
    cadenceLabel: 'per year',
    highlight: true,
    badge: 'Save 33%',
    summary: 'Year-round planning for every road trip and travel journal.',
    features: [
      'Everything in Monthly',
      'Save 33% over monthly billing',
      'Unlimited trip archive and media logbooks',
      'Priority route and discovery updates',
    ],
  },
  {
    id: 'lifetime',
    name: 'Lifetime',
    priceLabel: '$99.99',
    cadenceLabel: 'once',
    summary: 'Pay once and plan unlimited trips forever.',
    features: [
      'All Pro features forever',
      'No recurring subscription',
      'Web + iOS + Android access included',
    ],
  },
]

export function isPaidEntitlement(entitlements?: UserEntitlements | null, now = new Date()): boolean {
  if (!entitlements?.tier || entitlements.tier === 'free') return false
  if (entitlements.tier === 'lifetime') return true
  if (entitlements.tier === 'pro') {
    if (!entitlements.expiresAt) return true
    const expiresMs = Date.parse(entitlements.expiresAt)
    return Number.isFinite(expiresMs) && expiresMs > now.getTime()
  }
  return false
}

export function isWanderwheelPaidUser(
  user?: { roleNames?: string[] | null; entitlements?: UserEntitlements | null } | null,
  now = new Date(),
): boolean {
  if (!user) return false
  if (user.roleNames?.includes('Admin')) return true
  if (isPaidEntitlement(user.entitlements, now)) return true
  if (user.entitlements?.source === 'revenuecat') return false
  if (user.roleNames?.includes('Wanderwheel Follower')) return false
  if (user.entitlements?.tier === 'free') return false
  return true
}
/** Media uploads follow Wanderwheel paid status, except that an expired Pro grant never qualifies. */
export function canUploadJournalMedia(
  user?: { roleNames?: string[] | null; entitlements?: UserEntitlements | null } | null,
  now = new Date(),
): boolean {
  if (!user) return false
  // Staff accounts keep their CMS upload access.
  if (!user.roleNames?.includes('Customer') || user.roleNames.includes('Admin')) return true
  if (user.entitlements?.tier === 'pro') return isPaidEntitlement(user.entitlements, now)
  return isWanderwheelPaidUser(user, now)
}

/** Whether a mobile session already holds Pro, so subscription plans should not be offered. */
export function ownsWanderwheelPro(session?: {
  isPro?: boolean
  roleNames?: string[] | null
  entitlements?: UserEntitlements | null
} | null): boolean {
  return Boolean(session?.isPro) && canUploadJournalMedia(session)
}
