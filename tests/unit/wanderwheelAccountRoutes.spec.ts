import { createHmac } from 'node:crypto'
import { expect, it, vi } from 'vitest'
import { POST as webhook } from '@/app/(payload)/api/wanderwheel/account/webhook/route'
import { GET, POST } from '@/app/(payload)/api/wanderwheel/account/route'

const payload = vi.hoisted(() => ({
  secret: 'test-secret',
  sendEmail: vi.fn(),
  create: vi.fn(),
  find: vi.fn(async (_args?: { collection?: string; where?: { name?: { equals?: string } } }) => ({
    docs: [{ id: 'customer-role' }],
  })),
  count: vi.fn(async ({ where }) => ({ totalDocs: where ? 0 : 1 })),
}))
vi.mock('@payload-config', () => ({ default: {} }))
vi.mock('payload', () => ({ getPayload: async () => payload }))
vi.mock('@/lib/wanderwheel/cache', () => {
  const sent = new Set<string>()
  return {
    getCached: (_: unknown, key: string) => sent.has(key),
    setCached: (_: unknown, key: string) => sent.add(key),
  }
})

it('uses the paid mailbox and only the Customer role, ignoring client overrides', async () => {
  const link = 'https://buy.stripe.com/test_abc'
  vi.stubEnv('WANDERWHEEL_STRIPE_PAYMENT_LINK', link)
  vi.stubEnv('WANDERWHEEL_STRIPE_PAYMENT_LINK_ID', 'plink_abc')
  vi.stubEnv('STRIPE_WEBHOOKS_SIGNING_SECRET', 'whsec_test')
  vi.stubEnv('SMTP_HOST', 'example.com')
  vi.stubEnv('SMTP_FROM_ADDRESS', 'test@example.com')
  vi.stubEnv('SERVER_URL', 'https://example.com')
  vi.stubEnv('PAYLOAD_SECRET', 'test-secret')
  try {
    expect(await (await GET()).json()).toEqual({ url: link })
    const body = JSON.stringify({
      type: 'checkout.session.completed',
      livemode: false,
      data: {
        object: {
          id: 'cs_123',
          object: 'checkout.session',
          payment_link: 'plink_abc',
          payment_status: 'paid',
          amount_total: 100,
          customer_details: { email: 'guest@example.com' },
        },
      },
    })
    const time = Math.floor(Date.now() / 1000)
    const mac = createHmac('sha256', 'whsec_test')
      .update(time + '.' + body)
      .digest('hex')
    const event = () =>
      new Request('https://example.com', {
        method: 'POST',
        body,
        headers: { 'stripe-signature': 't=' + time + ',v1=' + mac },
      })
    expect((await webhook(event())).status).toBe(204)
    await webhook(event())
    expect(payload.sendEmail).toHaveBeenCalledTimes(1)
    const message = payload.sendEmail.mock.calls[0][0]
    expect(message.to).toBe('guest@example.com')
    const invite = message.text.split('#setup=')[1]
    const setup = () =>
      new Request('https://example.com', {
        method: 'POST',
        body: JSON.stringify({
          invite,
          email: 'other@example.com',
          roles: ['Admin'],
          password: 'test-password',
        }),
      })
    expect((await POST(setup())).status).toBe(200)
    expect(payload.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: {
          email: 'guest@example.com',
          password: 'test-password',
          roles: ['customer-role'],
          entitlements: { tier: 'pro', source: 'stripe' },
        },
      }),
    )
    payload.count.mockResolvedValueOnce({ totalDocs: 1 }).mockResolvedValueOnce({ totalDocs: 1 })
    expect((await POST(setup())).status).toBe(409)
    payload.count.mockResolvedValueOnce({ totalDocs: 0 })
    expect((await POST(setup())).status).toBe(503)
    expect(payload.create).toHaveBeenCalledTimes(1)
  } finally {
    vi.unstubAllEnvs()
  }
})

it('registers free followers with Customer and Wanderwheel Follower roles', async () => {
  vi.stubEnv('SMTP_HOST', 'example.com')
  vi.stubEnv('SMTP_FROM_ADDRESS', 'test@example.com')
  vi.stubEnv('SERVER_URL', 'https://example.com')
  vi.stubEnv('PAYLOAD_SECRET', 'test-secret')
  try {
    payload.find.mockImplementation(async (args) => {
      if (args?.collection === 'roles' && args.where?.name?.equals === 'Customer') {
        return { docs: [{ id: 'customer-role' }] }
      }
      if (args?.collection === 'roles' && args.where?.name?.equals === 'Wanderwheel Follower') {
        return { docs: [{ id: 'follower-role' }] }
      }
      return { docs: [] }
    })
    payload.count.mockImplementation(async (args?: { where?: { email?: { equals: string } } }) => {
      if (args?.where?.email) return { totalDocs: 0 }
      return { totalDocs: 1 }
    })
    payload.create.mockClear()

    const res = await POST(
      new Request('https://example.com', {
        method: 'POST',
        body: JSON.stringify({
          plan: 'follower',
          email: 'follower@example.com',
          password: 'test-password-long',
          name: '  Sam Trail  ',
        }),
      }),
    )
    expect(res.status).toBe(200)
    expect(payload.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: {
          email: 'follower@example.com',
          password: 'test-password-long',
          name: 'Sam Trail',
          roles: ['customer-role', 'follower-role'],
          entitlements: { tier: 'free', source: 'manual' },
        },
      }),
    )
  } finally {
    vi.unstubAllEnvs()
    payload.find.mockImplementation(async () => ({ docs: [{ id: 'customer-role' }] }))
  }
})
