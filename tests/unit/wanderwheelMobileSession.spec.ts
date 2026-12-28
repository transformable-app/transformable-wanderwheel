// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { PayloadRequest } from 'payload'
import { mobileEndpoints } from '@/endpoints/wanderwheel'
import { wanderwheelWebProducts } from '@/lib/wanderwheel/revenuecat'

const me = mobileEndpoints.find((endpoint) => endpoint.path === '/mobile/v1/me')!.handler
const createTrip = mobileEndpoints.find(
  (endpoint) => endpoint.path === '/mobile/v1/trips' && endpoint.method === 'post',
)!.handler

const uid = '507f1f77bcf86cd799439012'
const tripId = '507f1f77bcf86cd799439011'

function tripBody() {
  return {
    clientId: '216af889-75a7-4106-9414-000000000001',
    title: 'Test trip',
    origin: 'Portland, OR',
    originPoint: [-122.6765, 45.5231],
    days: [
      {
        id: 'day-1',
        date: new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 10),
        city: 'Seattle',
        region: 'WA',
        timeZone: 'America/Los_Angeles',
        center: [-122.3321, 47.6062],
      },
    ],
    currentDayId: 'day-1',
    plannedDistanceM: 0,
    traveledDistanceM: 0,
    status: 'planned',
  }
}

function sessionReq(
  user?: PayloadRequest['user'],
  findByID?: ReturnType<typeof vi.fn>,
) {
  return {
    method: 'GET',
    url: 'http://localhost/api/mobile/v1/me',
    headers: new Headers(),
    context: {},
    routeParams: {},
    payload: {
      findByID:
        findByID ??
        vi.fn(async ({ id }: { id: string }) => ({
          id,
          name: null,
          roleNames: user && 'roleNames' in user ? user.roleNames : [],
          entitlements:
            user && 'entitlements' in user ? user.entitlements : { tier: 'free', expiresAt: null, source: null },
          revenuecatId:
            user && 'revenuecatId' in user ? user.revenuecatId : undefined,
        })),
      logger: { error: vi.fn() },
    },
    user,
  } as unknown as PayloadRequest
}

function tripReq(user: NonNullable<PayloadRequest['user']>, payload: PayloadRequest['payload']) {
  return Object.assign(
    new Request('http://localhost/api/mobile/v1/trips', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(tripBody()),
    }),
    {
      context: {},
      payload,
      user,
      routeParams: {},
    },
  ) as unknown as PayloadRequest
}

afterEach(() => {
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})

describe('GET /mobile/v1/me billing session', () => {
  it.each([
    [undefined, uid],
    ['', uid],
    ['   ', uid],
    ['mapped', 'mapped'],
  ] as const)(
    'returns revenuecatId %s as %s and billingProducts with cache headers',
    async (revenuecatId, expected) => {
      const response = await me(
        sessionReq({ id: uid, collection: 'users', revenuecatId } as PayloadRequest['user']),
      )
      expect(response.headers.get('cache-control')).toBe('private, no-store')
      expect(await response.json()).toMatchObject({
        revenuecatId: expected,
        billingProducts: {
          monthly: expect.arrayContaining([wanderwheelWebProducts.monthly]),
          annual: expect.arrayContaining([wanderwheelWebProducts.annual]),
          lifetime: expect.arrayContaining([wanderwheelWebProducts.lifetime]),
        },
        freeLimits: { trips: 1 },
      })
    },
  )

  it('includes configured native product ID overrides in billingProducts', async () => {
    vi.stubEnv('REVENUECAT_IOS_MONTHLY_PRODUCT_ID', 'com.wanderwheel.monthly.ios')
    const response = await me(sessionReq({ id: uid, collection: 'users' } as PayloadRequest['user']))
    const body = await response.json()
    expect(body.billingProducts.monthly).toEqual(
      expect.arrayContaining(['com.wanderwheel.monthly.ios', wanderwheelWebProducts.monthly]),
    )
  })

  it('returns entitlements and isPro for free follower, upgraded follower, and legacy customer', async () => {
    const freeFollower = {
      id: uid,
      collection: 'users' as const,
      roleNames: ['Customer', 'Wanderwheel Follower'],
      entitlements: { tier: 'free', source: 'manual', expiresAt: null },
    }
    const upgradedFollower = {
      id: uid,
      collection: 'users' as const,
      roleNames: ['Customer', 'Wanderwheel Follower'],
      entitlements: {
        tier: 'pro',
        source: 'revenuecat',
        expiresAt: '2099-01-01T00:00:00.000Z',
      },
    }
    const legacyCustomer = {
      id: uid,
      collection: 'users' as const,
      roleNames: ['Customer'],
    }

    const freeRes = await me(sessionReq(freeFollower as PayloadRequest['user']))
    expect(await freeRes.json()).toMatchObject({
      entitlements: { tier: 'free', source: 'manual' },
      isPro: false,
      freeLimits: { trips: 1 },
    })

    const upgradedRes = await me(sessionReq(upgradedFollower as PayloadRequest['user']))
    expect(await upgradedRes.json()).toMatchObject({
      entitlements: { tier: 'pro', source: 'revenuecat' },
      isPro: true,
      freeLimits: { trips: 1 },
    })

    const legacyRes = await me(
      sessionReq(
        legacyCustomer as PayloadRequest['user'],
        vi.fn(async () => ({
          id: uid,
          name: null,
          roleNames: ['Customer'],
        })),
      ),
    )
    expect(await legacyRes.json()).toMatchObject({
      isPro: true,
      freeLimits: { trips: 1 },
    })
  })

  it('requires authentication', async () => {
    expect((await me(sessionReq())).status).toBe(401)
  })
})

describe('POST /mobile/v1/trips subscription gating', () => {
  function createPayloadMocks(ownedTrips: number) {
    const create = vi.fn(async ({ data }: { data: Record<string, unknown> }) => ({
      id: tripId,
      ...data,
    }))
    return {
      db: {
        collections: {
          trips: {
            updateOne: vi.fn(async () => ({ modifiedCount: 1 })),
            findOneAndUpdate: vi.fn(async () => ({ slug: 'test-trip' })),
          },
        },
      },
      logger: { error: vi.fn() },
      find: vi.fn(async () => ({ docs: [] })),
      count: vi.fn(async (args?: { collection?: string }) => {
        if (args?.collection === 'trips') return { totalDocs: ownedTrips }
        return { totalDocs: 0 }
      }),
      create,
      jobs: { queue: vi.fn() },
    }
  }

  it('blocks free followers at the one-trip limit with SUBSCRIPTION_REQUIRED', async () => {
    const payload = createPayloadMocks(1)
    const user = {
      id: uid,
      collection: 'users' as const,
      roleNames: ['Customer', 'Wanderwheel Follower'],
      entitlements: { tier: 'free', source: 'manual' },
    }
    const res = await createTrip(tripReq(user as unknown as NonNullable<PayloadRequest['user']>, payload as never))
    expect(res.status).toBe(402)
    expect((await res.json()).error.code).toBe('SUBSCRIPTION_REQUIRED')
    expect(payload.create).not.toHaveBeenCalled()
  })

  it('releases the reserved free slot when saving fails', async () => {
    const payload = createPayloadMocks(0)
    const updateOne = vi.fn(async () => ({ matchedCount: 1 }))
    Object.assign(payload.db.collections, { users: { updateOne } })
    payload.create.mockRejectedValueOnce(new Error('Write failed'))
    const user = {
      id: uid,
      collection: 'users',
      roleNames: ['Wanderwheel Follower'],
    } as NonNullable<PayloadRequest['user']>
    const response = await createTrip(tripReq(user, payload as never))
    expect(response.status).toBe(500)
    expect(updateOne).toHaveBeenCalledTimes(2)
    expect(updateOne).toHaveBeenLastCalledWith(
      { _id: uid, freeTripReservation: expect.any(Date) },
      { $unset: { freeTripReservation: 1 }, $inc: { freeTripsCreated: -1 } },
    )
  })

  it('allows RevenueCat Pro followers past the free trip gate', async () => {
    const payload = createPayloadMocks(1)
    const user = {
      id: uid,
      collection: 'users' as const,
      roleNames: ['Customer', 'Wanderwheel Follower'],
      entitlements: {
        tier: 'pro',
        source: 'revenuecat',
        expiresAt: '2099-01-01T00:00:00.000Z',
      },
    }
    const res = await createTrip(tripReq(user as unknown as NonNullable<PayloadRequest['user']>, payload as never))
    expect(res.status).toBe(201)
    expect(payload.create).toHaveBeenCalled()
  })

  it('blocks lapsed RevenueCat users at the one-trip limit', async () => {
    const payload = createPayloadMocks(1)
    const user = {
      id: uid,
      collection: 'users' as const,
      roleNames: ['Customer'],
      entitlements: { tier: 'free', source: 'revenuecat' },
    }
    const res = await createTrip(tripReq(user as unknown as NonNullable<PayloadRequest['user']>, payload as never))
    expect(res.status).toBe(402)
    expect((await res.json()).error.code).toBe('SUBSCRIPTION_REQUIRED')
    expect(payload.create).not.toHaveBeenCalled()
  })
})