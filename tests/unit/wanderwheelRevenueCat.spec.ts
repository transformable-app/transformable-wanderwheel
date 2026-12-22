// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest'
import { PRICING_PLANS } from '@/lib/wanderwheel/pricing'
import {
  proEntitlement,
  purchaseURL,
  resolveRevenueCatEntitlement,
  wanderwheelWebProducts,
} from '@/lib/wanderwheel/revenuecat'
import { GET } from '@/app/(payload)/api/wanderwheel/checkout/route'
import { POST } from '@/app/(payload)/api/wanderwheel/revenuecat/webhook/route'

const db = vi.hoisted(() => ({ auth: vi.fn(), find: vi.fn(), update: vi.fn() }))
vi.mock('@payload-config', () => ({ default: {} }))
vi.mock('payload', () => ({ getPayload: async () => db }))

const id = '507f1f77bcf86cd799439011'
type CheckoutUser = {
  collection: 'users'
  id: string
  revenuecatId: string
  entitlements?: { tier?: string; source?: string; expiresAt?: string | null }
}

function reqUser(entitlements?: CheckoutUser['entitlements']): CheckoutUser {
  return { collection: 'users', id, revenuecatId: id, entitlements }
}

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  vi.resetAllMocks()
})

function setupCheckout() {
  vi.stubEnv('REVENUECAT_WEBHOOK_SECRET', 'webhook-secret')
  vi.stubEnv('REVENUECAT_SECRET_API_KEY', 'server-key')
  vi.stubEnv('REVENUECAT_ENVIRONMENT', 'PRODUCTION')
  vi.stubEnv('REVENUECAT_PURCHASE_LINK', 'https://pay.rev.cat/demo')
}

function setupWebhook() {
  setupCheckout()
}

function subscriber(productId: string, expiresDate: string | null) {
  return {
    subscriber: {
      entitlements: {
        [proEntitlement]: { product_identifier: productId, expires_date: expiresDate },
      },
    },
  }
}

function checkoutRequest(plan?: string) {
  const url = plan
    ? `https://example.org/api/wanderwheel/checkout?plan=${plan}`
    : 'https://example.org/api/wanderwheel/checkout'
  return new Request(url)
}

async function checkoutLocation(request: Request) {
  const res = await GET(request)
  expect(res.status).toBe(303)
  expect(res.headers.get('cache-control')).toBe('private, no-store')
  return res.headers.get('location')
}

function webhookPost(body: unknown, auth = 'Bearer webhook-secret') {
  return POST(
    new Request('https://example.org/api/wanderwheel/revenuecat/webhook', {
      method: 'POST',
      headers: { Authorization: auth, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }),
  )
}

describe('Wanderwheel RevenueCat billing', () => {
  it('keeps Wanderwheel pricing on PRICING_PLANS', () => {
    expect(PRICING_PLANS.map((p) => p.priceLabel)).toEqual(['$0', '$4.99', '$39.99', '$99.99'])
  })

  describe('purchaseURL', () => {
    it('builds production links and strips app_user_id', () => {
      expect(purchaseURL('https://pay.rev.cat/demo', id)).toBe(
        `https://pay.rev.cat/demo/${encodeURIComponent(id)}`,
      )
      expect(purchaseURL('https://pay.rev.cat/demo/', id)).toBe(
        `https://pay.rev.cat/demo/${encodeURIComponent(id)}`,
      )
      expect(purchaseURL('https://pay.rev.cat/demo/?app_user_id=other', id)).toBe(
        `https://pay.rev.cat/demo/${encodeURIComponent(id)}`,
      )
    })

    it('builds sandbox-prefixed links', () => {
      expect(purchaseURL('https://pay.rev.cat/sandbox/demo', id)).toBe(
        `https://pay.rev.cat/sandbox/demo/${encodeURIComponent(id)}`,
      )
    })

    it('rejects non-RevenueCat hosts, credentials, hash, and placeholder tokens', () => {
      expect(purchaseURL('https://evil.example.org/demo', id)).toBeNull()
      expect(purchaseURL('https://user:pass@pay.rev.cat/demo', id)).toBeNull()
      expect(purchaseURL('https://pay.rev.cat/demo#frag', id)).toBeNull()
      expect(purchaseURL('https://pay.rev.cat/token', id)).toBeNull()
      expect(purchaseURL('https://pay.rev.cat/sandbox', id)).toBeNull()
      expect(purchaseURL('https://pay.rev.cat/demo%2Fother', id)).toBeNull()
      expect(purchaseURL('https://pay.rev.cat/demo/other', id)).toBeNull()
    })

    it('rejects path traversal and empty customer IDs', () => {
      expect(purchaseURL('https://pay.rev.cat/demo', '.')).toBeNull()
      expect(purchaseURL('https://pay.rev.cat/demo', '..')).toBeNull()
      expect(purchaseURL('https://pay.rev.cat/demo', '')).toBeNull()
    })
  })

  describe('GET /api/wanderwheel/checkout', () => {
    it('redirects signed-out users to upgrade URLs per plan', async () => {
      setupCheckout()
      db.auth.mockResolvedValue({ user: null })
      expect(await checkoutLocation(checkoutRequest('monthly'))).toBe('/?upgrade=monthly')
      expect(await checkoutLocation(checkoutRequest('annual'))).toBe('/?upgrade=annual')
      expect(await checkoutLocation(checkoutRequest('lifetime'))).toBe('/?upgrade=lifetime')
      expect(await checkoutLocation(checkoutRequest())).toBe('/?upgrade=pro')
    })

    it('redirects unknown plan query params to pricing', async () => {
      setupCheckout()
      db.auth.mockResolvedValue({ user: reqUser() })
      expect(await checkoutLocation(checkoutRequest('enterprise'))).toBe('/pricing')
    })

    it('redirects owned accounts and allows pro upgrade to lifetime', async () => {
      setupCheckout()
      db.auth.mockResolvedValue({
        user: reqUser({ tier: 'lifetime', source: 'revenuecat' }),
      })
      expect(await checkoutLocation(checkoutRequest('lifetime'))).toBe(
        '/pricing?checkout=owned&plan=lifetime',
      )

      db.auth.mockResolvedValue({
        user: reqUser({
          tier: 'pro',
          source: 'revenuecat',
          expiresAt: '2099-01-01T00:00:00.000Z',
        }),
      })
      expect(await checkoutLocation(checkoutRequest('monthly'))).toBe('/pricing?checkout=owned')
      expect(await checkoutLocation(checkoutRequest('annual'))).toBe('/pricing?checkout=owned')
      expect(await checkoutLocation(checkoutRequest('lifetime'))).toBe(
        `https://pay.rev.cat/demo/${encodeURIComponent(id)}`,
      )
    })

    it('uses per-plan purchase links with fallback', async () => {
      setupCheckout()
      db.auth.mockResolvedValue({ user: reqUser() })
      vi.stubEnv('REVENUECAT_MONTHLY_PURCHASE_LINK', 'https://pay.rev.cat/monthly')
      vi.stubEnv('REVENUECAT_ANNUAL_PURCHASE_LINK', 'https://pay.rev.cat/annual')
      vi.stubEnv('REVENUECAT_LIFETIME_PURCHASE_LINK', 'https://pay.rev.cat/lifetime')
      expect(await checkoutLocation(checkoutRequest('monthly'))).toBe(
        `https://pay.rev.cat/monthly/${encodeURIComponent(id)}`,
      )
      expect(await checkoutLocation(checkoutRequest('annual'))).toBe(
        `https://pay.rev.cat/annual/${encodeURIComponent(id)}`,
      )
      expect(await checkoutLocation(checkoutRequest('lifetime'))).toBe(
        `https://pay.rev.cat/lifetime/${encodeURIComponent(id)}`,
      )
      vi.unstubAllEnvs()
      setupCheckout()
      db.auth.mockResolvedValue({ user: reqUser() })
      expect(await checkoutLocation(checkoutRequest('monthly'))).toBe(
        `https://pay.rev.cat/demo/${encodeURIComponent(id)}`,
      )
    })

    it('surfaces RC01–RC05 checkout diagnostics', async () => {
      setupCheckout()
      db.auth.mockResolvedValue({ user: reqUser() })
      const request = checkoutRequest('monthly')
      for (const [name, value, code] of [
        ['REVENUECAT_PURCHASE_LINK', '', 'RC01'],
        ['REVENUECAT_PURCHASE_LINK', 'https://pay.rev.cat/token', 'RC02'],
        ['REVENUECAT_PURCHASE_LINK', 'https://evil.example.org/demo', 'RC02'],
        ['REVENUECAT_WEBHOOK_SECRET', '', 'RC03'],
        ['REVENUECAT_SECRET_API_KEY', '', 'RC04'],
      ] as const) {
        setupCheckout()
        vi.stubEnv(name, value)
        db.auth.mockResolvedValue({ user: reqUser() })
        expect(await checkoutLocation(request)).toBe(`/pricing?checkout=unavailable&ref=${code}`)
      }
    })

    it('preserves sandbox paths only in SANDBOX and strips app_user_id', async () => {
      setupCheckout()
      db.auth.mockResolvedValue({ user: reqUser() })
      const request = checkoutRequest('annual')
      const withLink = async (path: string, env = 'PRODUCTION') => {
        setupCheckout()
        vi.stubEnv('REVENUECAT_ENVIRONMENT', env)
        vi.stubEnv('REVENUECAT_PURCHASE_LINK', `https://pay.rev.cat/${path}`)
        db.auth.mockResolvedValue({ user: reqUser() })
        return checkoutLocation(request)
      }
      expect(await withLink('sandbox/demo/')).toBe('/pricing?checkout=unavailable&ref=RC05')
      vi.stubEnv('REVENUECAT_ENVIRONMENT', 'SANDBOX')
      expect(await withLink('sandbox/demo/', 'SANDBOX')).toBe(
        `https://pay.rev.cat/sandbox/demo/${encodeURIComponent(id)}`,
      )
      expect(await withLink('sandbox/demo/?app_user_id=other', 'SANDBOX')).toBe(
        `https://pay.rev.cat/sandbox/demo/${encodeURIComponent(id)}`,
      )
      for (const path of [
        'sandbox',
        'sandbox/',
        'sandbox/demo/other',
        'sandbox/demo%2Fother',
        'other/demo',
      ]) {
        expect(await withLink(path, 'SANDBOX')).toBe('/pricing?checkout=unavailable&ref=RC02')
      }
    })
  })

  describe('POST /api/wanderwheel/revenuecat/webhook', () => {
    it('returns 503 when webhook secret or server key is missing', async () => {
      vi.stubEnv('REVENUECAT_WEBHOOK_SECRET', '')
      expect((await webhookPost({ event: { type: 'x', app_user_id: id } })).status).toBe(503)

      setupWebhook()
      db.find.mockResolvedValueOnce({ docs: [{ id, entitlements: { tier: 'free' } }] })
      vi.stubGlobal(
        'fetch',
        vi.fn().mockResolvedValue(Response.json(subscriber(wanderwheelWebProducts.monthly, null))),
      )
      vi.stubEnv('REVENUECAT_SECRET_API_KEY', '')
      expect(
        (
          await webhookPost({
            event: {
              type: 'INITIAL_PURCHASE',
              environment: 'PRODUCTION',
              app_user_id: id,
              product_id: wanderwheelWebProducts.monthly,
            },
          })
        ).status,
      ).toBe(503)
    })

    it('returns 401 on wrong auth and 400 on invalid payload', async () => {
      setupWebhook()
      expect(
        (await webhookPost({ event: { type: 'x', app_user_id: id } }, 'Bearer wrong')).status,
      ).toBe(401)
      expect((await webhookPost({ notEvent: true })).status).toBe(400)
    })

    it('accepts raw webhook secret without Bearer prefix', async () => {
      setupWebhook()
      vi.stubGlobal('fetch', vi.fn())
      const res = await webhookPost(
        {
          event: {
            type: 'INITIAL_PURCHASE',
            environment: 'SANDBOX',
            app_user_id: id,
            product_id: wanderwheelWebProducts.monthly,
          },
        },
        'webhook-secret',
      )
      expect(res.status).toBe(200)
    })

    it('ignores wrong environment, unrelated products, and unsupported events without DB writes', async () => {
      setupWebhook()
      const send = (body: unknown) => webhookPost(body)
      await send({
        event: {
          type: 'INITIAL_PURCHASE',
          environment: 'SANDBOX',
          app_user_id: id,
          product_id: wanderwheelWebProducts.monthly,
        },
      })
      await send({
        event: {
          type: 'INITIAL_PURCHASE',
          environment: 'PRODUCTION',
          app_user_id: id,
          product_id: 'other_sku',
        },
      })
      await send({
        event: {
          type: 'UNKNOWN_EVENT',
          environment: 'PRODUCTION',
          app_user_id: id,
          product_id: wanderwheelWebProducts.monthly,
        },
      })
      expect(db.find).not.toHaveBeenCalled()
      expect(db.update).not.toHaveBeenCalled()
    })

    it('returns USER_NOT_FOUND for missing, ambiguous, or conflicting users', async () => {
      setupWebhook()
      vi.stubGlobal('fetch', vi.fn())
      const body = {
        event: {
          type: 'INITIAL_PURCHASE',
          environment: 'PRODUCTION',
          app_user_id: id,
          product_id: wanderwheelWebProducts.monthly,
        },
      }
      db.find.mockResolvedValueOnce({ docs: [] })
      expect(await (await webhookPost(body)).json()).toEqual({
        synced: false,
        reason: 'USER_NOT_FOUND',
      })

      db.find.mockResolvedValueOnce({ docs: [{ id }, { id: 'other' }] })
      expect(await (await webhookPost(body)).json()).toEqual({
        synced: false,
        reason: 'USER_NOT_FOUND',
      })

      db.find.mockResolvedValueOnce({
        docs: [{ id, revenuecatId: 'different', entitlements: { tier: 'free' } }],
      })
      expect(await (await webhookPost(body)).json()).toEqual({
        synced: false,
        reason: 'USER_NOT_FOUND',
      })
      expect(db.update).not.toHaveBeenCalled()
    })

    it('syncs monthly, annual, and lifetime from live subscriber state', async () => {
      setupWebhook()
      const future = new Date(Date.now() + 86_400_000 * 30).toISOString()
      const cases: Array<{
        product: string
        expires: string | null
        tier: 'pro' | 'lifetime'
        expiresAt: string | null
      }> = [
        { product: wanderwheelWebProducts.monthly, expires: future, tier: 'pro', expiresAt: future },
        { product: wanderwheelWebProducts.annual, expires: future, tier: 'pro', expiresAt: future },
        {
          product: wanderwheelWebProducts.lifetime,
          expires: null,
          tier: 'lifetime',
          expiresAt: null,
        },
      ]
      for (const c of cases) {
        db.find.mockResolvedValueOnce({ docs: [{ id, entitlements: { tier: 'free' } }] })
        const fetchMock = vi
          .fn()
          .mockResolvedValueOnce(Response.json(subscriber(c.product, c.expires)))
        vi.stubGlobal('fetch', fetchMock)
        const res = await webhookPost({
          event: {
            type: 'INITIAL_PURCHASE',
            environment: 'PRODUCTION',
            app_user_id: id,
            product_id: c.product,
          },
        })
        expect(await res.json()).toEqual({ synced: true, tier: c.tier })
        expect(db.update).toHaveBeenLastCalledWith(
          expect.objectContaining({
            data: {
              revenuecatId: id,
              entitlements: expect.objectContaining({
                tier: c.tier,
                source: 'revenuecat',
                expiresAt: c.expiresAt,
              }),
            },
          }),
        )
        expect(fetchMock).toHaveBeenCalledWith(
          `https://api.revenuecat.com/v1/subscribers/${encodeURIComponent(id)}`,
          expect.objectContaining({
            headers: expect.objectContaining({ Authorization: 'Bearer server-key' }),
          }),
        )
      }
    })

    it('honors configured native product identifiers and sandbox subscriber reads', async () => {
      setupWebhook()
      vi.stubEnv('REVENUECAT_ENVIRONMENT', 'SANDBOX')
      vi.stubEnv('REVENUECAT_ANDROID_LIFETIME_PRODUCT_ID', 'com.wanderwheel.lifetime.android')
      const native = 'com.wanderwheel.lifetime.android'
      db.find.mockResolvedValueOnce({ docs: [{ id, entitlements: { tier: 'free' } }] })
      const fetchMock = vi.fn().mockResolvedValueOnce(Response.json(subscriber(native, null)))
      vi.stubGlobal('fetch', fetchMock)
      const res = await webhookPost({
        event: {
          type: 'NON_RENEWING_PURCHASE',
          environment: 'SANDBOX',
          app_user_id: id,
          product_id: native,
        },
      })
      expect(await res.json()).toEqual({ synced: true, tier: 'lifetime' })
      expect(fetchMock.mock.calls[0][1].headers['X-Is-Sandbox']).toBe('true')
    })

    it('keeps active cancelled subscriptions pro until expiration', async () => {
      setupWebhook()
      const future = new Date(Date.now() + 86_400_000 * 7).toISOString()
      db.find.mockResolvedValueOnce({
        docs: [
          {
            id,
            revenuecatId: id,
            entitlements: { tier: 'free', source: 'revenuecat' },
          },
        ],
      })
      vi.stubGlobal(
        'fetch',
        vi.fn().mockResolvedValueOnce(
          Response.json(subscriber(wanderwheelWebProducts.monthly, future)),
        ),
      )
      const res = await webhookPost({
        event: {
          type: 'CANCELLATION',
          environment: 'PRODUCTION',
          app_user_id: id,
          product_id: wanderwheelWebProducts.monthly,
        },
      })
      expect(await res.json()).toEqual({ synced: true, tier: 'pro' })
    })

    it('downgrades expired or refunded RevenueCat grants to free', async () => {
      setupWebhook()
      const past = new Date(Date.now() - 86_400_000).toISOString()
      db.find.mockResolvedValueOnce({
        docs: [
          {
            id,
            revenuecatId: id,
            entitlements: {
              tier: 'pro',
              source: 'revenuecat',
              expiresAt: '2099-01-01T00:00:00.000Z',
            },
          },
        ],
      })
      vi.stubGlobal(
        'fetch',
        vi
          .fn()
          .mockResolvedValueOnce(Response.json(subscriber(wanderwheelWebProducts.monthly, past))),
      )
      expect(
        await (
          await webhookPost({
            event: {
              type: 'EXPIRATION',
              environment: 'PRODUCTION',
              app_user_id: id,
              product_id: wanderwheelWebProducts.monthly,
            },
          })
        ).json(),
      ).toEqual({ synced: true, tier: 'free' })

      db.find.mockResolvedValueOnce({
        docs: [
          {
            id,
            revenuecatId: id,
            entitlements: { tier: 'lifetime', source: 'revenuecat', expiresAt: null },
          },
        ],
      })
      vi.stubGlobal(
        'fetch',
        vi.fn().mockResolvedValueOnce(Response.json({ subscriber: { entitlements: {} } })),
      )
      expect(
        await (
          await webhookPost({
            event: {
              type: 'CANCELLATION',
              environment: 'PRODUCTION',
              app_user_id: id,
              product_id: wanderwheelWebProducts.lifetime,
            },
          })
        ).json(),
      ).toEqual({ synced: true, tier: 'free' })
    })

    it('does not restore access on replayed purchase after refund', async () => {
      setupWebhook()
      db.find.mockResolvedValueOnce({
        docs: [
          {
            id,
            revenuecatId: id,
            entitlements: { tier: 'free', source: 'revenuecat' },
          },
        ],
      })
      vi.stubGlobal(
        'fetch',
        vi.fn().mockResolvedValueOnce(Response.json({ subscriber: { entitlements: {} } })),
      )
      expect(
        await (
          await webhookPost({
            event: {
              type: 'NON_RENEWING_PURCHASE',
              environment: 'PRODUCTION',
              app_user_id: id,
              product_id: wanderwheelWebProducts.lifetime,
            },
          })
        ).json(),
      ).toEqual({ synced: false })
      expect(db.update).not.toHaveBeenCalled()
    })

    it('preserves stripe and manual grants when RevenueCat entitlement is absent', async () => {
      setupWebhook()
      for (const previous of [
        { tier: 'pro', source: 'stripe', expiresAt: '2099-01-01T00:00:00.000Z' },
        { tier: 'lifetime', source: 'manual', expiresAt: null },
      ] as const) {
        db.find.mockResolvedValueOnce({ docs: [{ id, revenuecatId: id, entitlements: previous }] })
        vi.stubGlobal(
          'fetch',
          vi.fn().mockResolvedValueOnce(Response.json({ subscriber: { entitlements: {} } })),
        )
        expect(
          await (
            await webhookPost({
              event: {
                type: 'EXPIRATION',
                environment: 'PRODUCTION',
                app_user_id: id,
                product_id: wanderwheelWebProducts.monthly,
              },
            })
          ).json(),
        ).toEqual({ synced: false })
      }
      expect(db.update).not.toHaveBeenCalled()
    })

    it('does not overwrite non-RevenueCat lifetime with RevenueCat pro', async () => {
      setupWebhook()
      const future = new Date(Date.now() + 86_400_000 * 30).toISOString()
      db.find.mockResolvedValueOnce({
        docs: [
          {
            id,
            revenuecatId: id,
            entitlements: { tier: 'lifetime', source: 'stripe', expiresAt: null },
          },
        ],
      })
      vi.stubGlobal(
        'fetch',
        vi
          .fn()
          .mockResolvedValueOnce(Response.json(subscriber(wanderwheelWebProducts.monthly, future))),
      )
      expect(
        await (
          await webhookPost({
            event: {
              type: 'RENEWAL',
              environment: 'PRODUCTION',
              app_user_id: id,
              product_id: wanderwheelWebProducts.monthly,
            },
          })
        ).json(),
      ).toEqual({ synced: false })
      expect(db.update).not.toHaveBeenCalled()
    })

    it('skips duplicate delivery when subscriber state is unchanged', async () => {
      setupWebhook()
      const expiresAt = new Date(Date.now() + 86_400_000 * 30).toISOString()
      db.find.mockResolvedValueOnce({
        docs: [
          {
            id,
            revenuecatId: id,
            entitlements: { tier: 'pro', source: 'revenuecat', expiresAt },
          },
        ],
      })
      vi.stubGlobal(
        'fetch',
        vi
          .fn()
          .mockResolvedValueOnce(
            Response.json(subscriber(wanderwheelWebProducts.annual, expiresAt)),
          ),
      )
      expect(
        await (
          await webhookPost({
            event: {
              type: 'RENEWAL',
              environment: 'PRODUCTION',
              app_user_id: id,
              product_id: wanderwheelWebProducts.annual,
            },
          })
        ).json(),
      ).toEqual({ synced: false })
      expect(db.update).not.toHaveBeenCalled()
    })

    it('returns 503 on upstream failures without updating the database', async () => {
      setupWebhook()
      db.find.mockResolvedValueOnce({ docs: [{ id, entitlements: { tier: 'free' } }] })
      vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(new Response(null, { status: 502 })))
      expect(
        (
          await webhookPost({
            event: {
              type: 'INITIAL_PURCHASE',
              environment: 'PRODUCTION',
              app_user_id: id,
              product_id: wanderwheelWebProducts.monthly,
            },
          })
        ).status,
      ).toBe(503)
      expect(db.update).not.toHaveBeenCalled()

      db.find.mockResolvedValueOnce({ docs: [{ id, entitlements: { tier: 'free' } }] })
      vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(Response.json({ bad: true })))
      expect(
        (
          await webhookPost({
            event: {
              type: 'INITIAL_PURCHASE',
              environment: 'PRODUCTION',
              app_user_id: id,
              product_id: wanderwheelWebProducts.monthly,
            },
          })
        ).status,
      ).toBe(503)
      expect(db.update).not.toHaveBeenCalled()
    })
  })

  describe('resolveRevenueCatEntitlement', () => {
    it('maps wanderwheel_pro subscriber JSON to tier grants', () => {
      const future = new Date(Date.now() + 86_400_000).toISOString()
      const past = new Date(Date.now() - 86_400_000).toISOString()
      expect(resolveRevenueCatEntitlement(subscriber(wanderwheelWebProducts.monthly, future))).toEqual({
        tier: 'pro',
        source: 'revenuecat',
        expiresAt: new Date(future).toISOString(),
      })
      expect(resolveRevenueCatEntitlement(subscriber(wanderwheelWebProducts.lifetime, null))).toEqual({
        tier: 'lifetime',
        source: 'revenuecat',
        expiresAt: null,
      })
      expect(resolveRevenueCatEntitlement(subscriber(wanderwheelWebProducts.annual, past))).toEqual({
        tier: 'free',
        source: 'revenuecat',
        expiresAt: null,
      })
      expect(resolveRevenueCatEntitlement({ subscriber: { entitlements: {} } })).toEqual({
        tier: 'free',
        source: 'revenuecat',
        expiresAt: null,
      })
      expect(
        resolveRevenueCatEntitlement(
          subscriber('wanderwheel_unknown_sku', new Date(Date.now() + 86_400_000).toISOString()),
        ),
      ).toEqual({
        tier: 'free',
        source: 'revenuecat',
        expiresAt: null,
      })
    })

    it('maps configured iOS and Android product identifiers', () => {
      vi.stubEnv('REVENUECAT_IOS_MONTHLY_PRODUCT_ID', 'com.wanderwheel.monthly.ios')
      const future = new Date(Date.now() + 86_400_000).toISOString()
      expect(
        resolveRevenueCatEntitlement(subscriber('com.wanderwheel.monthly.ios', future)),
      ).toEqual({
        tier: 'pro',
        source: 'revenuecat',
        expiresAt: new Date(future).toISOString(),
      })
    })
  })
})