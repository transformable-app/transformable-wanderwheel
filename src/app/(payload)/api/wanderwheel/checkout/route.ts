import config from '@payload-config'
import { getPayload } from 'payload'
import { isPaidEntitlement, type UserEntitlements } from '@/lib/wanderwheel/pricing'
import { isPaidPlanId, purchaseURL, revenueCatSettings } from '@/lib/wanderwheel/revenuecat'

type BillingUser = {
  id: string | number
  revenuecatId?: string | null
  entitlements?: UserEntitlements | null
}

export async function GET(request: Request) {
  const redirect = (location: string) =>
    new Response(null, {
      status: 303,
      headers: { Location: location, 'Cache-Control': 'private, no-store' },
    })

  const rawPlan = new URL(request.url).searchParams.get('plan')?.trim().toLowerCase()
  if (rawPlan && !isPaidPlanId(rawPlan)) {
    return redirect('/pricing')
  }
  const plan = isPaidPlanId(rawPlan) ? rawPlan : undefined

  const payload = await getPayload({ config })
  const { user } = await payload.auth({ headers: request.headers })
  if (user?.collection !== 'users') {
    return redirect('/?upgrade=' + (plan ?? 'pro'))
  }
  const billing = user as unknown as BillingUser
  if (billing.entitlements?.tier === 'lifetime') {
    return redirect('/pricing?checkout=owned&plan=lifetime')
  }
  if (isPaidEntitlement(billing.entitlements) && plan !== 'lifetime') {
    return redirect('/pricing?checkout=owned')
  }

  const { link, secret, key, environment } = revenueCatSettings(plan)
  const customerId = billing.revenuecatId?.trim() || String(user.id)
  const url = purchaseURL(link, customerId)
  const unavailable = (code: string, setting: string) => {
    console.error('[Wanderwheel checkout]', code, setting)
    return redirect('/pricing?checkout=unavailable&ref=' + code)
  }
  if (!link) return unavailable('RC01', 'Missing REVENUECAT_PURCHASE_LINK')
  if (!url) return unavailable('RC02', 'Invalid REVENUECAT_PURCHASE_LINK or customer ID')
  if (environment !== 'SANDBOX' && new URL(url).pathname.startsWith('/sandbox/')) {
    return unavailable('RC05', 'Sandbox purchase link configured for production')
  }
  if (!secret) return unavailable('RC03', 'Missing REVENUECAT_WEBHOOK_SECRET')
  if (!key) return unavailable('RC04', 'Missing REVENUECAT_SECRET_API_KEY')
  return redirect(url)
}