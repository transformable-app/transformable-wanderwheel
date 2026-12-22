import { describe, expect, it, vi } from 'vitest'
import { storeCheckout } from '../../apps/mobile/src/lib/storeCheckout'
import { wanderwheelWebProducts } from '@/lib/wanderwheel/revenuecat'
import type { PaidPlanId } from '@/lib/wanderwheel/pricing'

function fixture(plan: PaidPlanId) {
  const productId = wanderwheelWebProducts[plan]
  const store = {
    getAppUserID: vi.fn().mockResolvedValue('customer'),
    purchasePackage: vi.fn().mockResolvedValue({ customerInfo: { originalAppUserId: 'customer' } }),
    restorePurchases: vi.fn().mockResolvedValue({ originalAppUserId: 'customer' }),
  }
  const me = {
    id: 'id',
    email: 'test@example.org',
    name: null,
    roleNames: [],
    entitlements: {},
    revenuecatId: 'customer',
    isPro: false,
    billingProducts: {
      monthly: [wanderwheelWebProducts.monthly],
      annual: [wanderwheelWebProducts.annual],
      lifetime: [wanderwheelWebProducts.lifetime],
    },
  }
  const pack = { product: { identifier: productId } }
  const run = (restore = false, current = true) =>
    storeCheckout(
      store,
      'customer',
      me as never,
      () => current,
      restore ? { restore: true } : { restore: false, plan, pack },
    )
  return { store, me, pack, run, plan }
}

describe('Wanderwheel mobile store checkout', () => {
  it.each(['monthly', 'annual', 'lifetime'] as const)(
    'purchases approved %s packages and leaves grants to Payload',
    async (plan) => {
      const { store, me, pack, run } = fixture(plan)
      await run()
      expect(store.purchasePackage).toHaveBeenCalledWith(pack)
      expect(me.isPro).toBe(false)
    },
  )

  it('blocks stale sessions, identity mismatches, server revenuecatId mismatch, and unapproved SKUs', async () => {
    const { store, me, run } = fixture('lifetime')
    await expect(run(false, false)).rejects.toThrow('Account changed')
    store.getAppUserID.mockResolvedValueOnce('another')
    await expect(run(true)).rejects.toThrow('Account changed')
    me.billingProducts!.lifetime = []
    await expect(run()).rejects.toThrow('Store product unavailable')
    me.revenuecatId = 'another'
    me.billingProducts!.lifetime = [wanderwheelWebProducts.lifetime]
    await expect(run(true)).rejects.toThrow('Account changed')
    expect(store.restorePurchases).not.toHaveBeenCalled()
    expect(store.purchasePackage).not.toHaveBeenCalled()
  })

  it('rejects wrong-plan SKUs', async () => {
    const { store } = fixture('lifetime')
    await expect(
      storeCheckout(
        store,
        'customer',
        {
          id: 'id',
          email: 'test@example.org',
          name: null,
          roleNames: [],
          entitlements: {},
          revenuecatId: 'customer',
          isPro: false,
          billingProducts: {
            monthly: [wanderwheelWebProducts.monthly],
            annual: [wanderwheelWebProducts.annual],
            lifetime: [wanderwheelWebProducts.lifetime],
          },
        } as never,
        () => true,
        {
          restore: false,
          plan: 'lifetime',
          pack: { product: { identifier: wanderwheelWebProducts.monthly } },
        },
      ),
    ).rejects.toThrow('Store product unavailable')
    expect(store.purchasePackage).not.toHaveBeenCalled()
  })

  it('allows restore without offerings and avoids rebilling active accounts', async () => {
    const { store, me, run } = fixture('monthly')
    me.entitlements = { tier: 'lifetime', source: 'revenuecat' }
    me.isPro = true
    expect(await run()).toBeNull()

    me.entitlements = {
      tier: 'pro',
      source: 'revenuecat',
      expiresAt: '2099-01-01T00:00:00.000Z',
    }
    expect(await run()).toBeNull()

    me.isPro = true
    me.entitlements = {
      tier: 'pro',
      source: 'revenuecat',
      expiresAt: '2099-01-01T00:00:00.000Z',
    }
    const lifetime = fixture('lifetime')
    lifetime.me.isPro = true
    lifetime.me.entitlements = me.entitlements
    expect(
      await storeCheckout(
        lifetime.store,
        'customer',
        lifetime.me as never,
        () => true,
        {
          restore: false,
          plan: 'lifetime',
          pack: lifetime.pack,
        },
      ),
    ).not.toBeNull()

    delete (me as { billingProducts?: typeof me.billingProducts }).billingProducts
    me.isPro = false
    me.entitlements = {}
    await run(true)
    expect(store.restorePurchases).toHaveBeenCalledOnce()
    expect(store.purchasePackage).not.toHaveBeenCalled()
  })
})