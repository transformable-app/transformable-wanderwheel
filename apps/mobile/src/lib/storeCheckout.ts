import type { MobileSession } from '@web/lib/wanderwheel/client'
import { ownsWanderwheelPro, type PaidPlanId } from '@web/lib/wanderwheel/pricing'

type Package = { product: { identifier: string } }

type Store<P extends Package, Info> = {
  getAppUserID(): Promise<string>
  restorePurchases(): Promise<Info>
  purchasePackage(pack: P): Promise<{ customerInfo: Info }>
}

// Re-check identity immediately before opening a native sheet. A cached offer can
// outlive the account or the server configuration that originally loaded it.
export async function storeCheckout<P extends Package, Info>(
  store: Store<P, Info>,
  account: string,
  me: MobileSession,
  current: () => boolean,
  action: { restore: true } | { restore: false; plan: PaidPlanId; pack: P },
) {
  if (me.revenuecatId !== account || (await store.getAppUserID()) !== account || !current())
    throw new Error('Account changed')
  if (action.restore) return store.restorePurchases()
  if (me.entitlements?.tier === 'lifetime') return null
  if (ownsWanderwheelPro(me) && action.plan !== 'lifetime') return null
  if (!me.billingProducts?.[action.plan]?.includes(action.pack.product.identifier))
    throw new Error('Store product unavailable')
  return (await store.purchasePackage(action.pack)).customerInfo
}