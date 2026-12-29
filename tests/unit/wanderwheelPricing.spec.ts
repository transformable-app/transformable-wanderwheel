import { describe, expect, it } from 'vitest'
import {
  FREE_AI_PROMPTS,
  FREE_MAX_TRIPS,
  PRICING_PLANS,
  isPaidEntitlement,
  isWanderwheelPaidUser,
} from '@/lib/wanderwheel/pricing'

describe('Wanderwheel pricing and entitlements', () => {
  it('exposes free-tier trip limit and public plan catalog', () => {
    expect(FREE_MAX_TRIPS).toBe(1)
    expect(FREE_AI_PROMPTS).toBe(5)
    expect(PRICING_PLANS.map((p) => p.id)).toEqual(['free', 'monthly', 'annual', 'lifetime'])
    expect(PRICING_PLANS.map((p) => p.priceLabel)).toEqual(['$0', '$4.99', '$39.99', '$99.99'])
    expect(PRICING_PLANS.find((p) => p.id === 'free')?.features).toContain('5 AI planning prompts')
    expect(PRICING_PLANS.find((p) => p.id === 'annual')?.highlight).toBe(true)
  })

  describe('isPaidEntitlement', () => {
    const now = new Date('2026-06-01T12:00:00.000Z')

    it.each([
      [null, false],
      [undefined, false],
      [{ tier: 'free' }, false],
      [{ tier: 'lifetime' }, true],
      [{ tier: 'pro' }, true],
      [{ tier: 'pro', expiresAt: '2026-12-01T00:00:00.000Z' }, true],
      [{ tier: 'pro', expiresAt: '2026-01-01T00:00:00.000Z' }, false],
      [{ tier: 'pro', expiresAt: 'not-a-date' }, false],
    ] as const)('evaluates %j as paid=%s', (entitlements, paid) => {
      expect(isPaidEntitlement(entitlements, now)).toBe(paid)
    })
  })

  describe('isWanderwheelPaidUser', () => {
    const now = new Date('2026-06-01T12:00:00.000Z')
    const future = '2099-01-01T00:00:00.000Z'

    it('treats admins as paid regardless of entitlements', () => {
      expect(
        isWanderwheelPaidUser(
          {
            roleNames: ['Admin'],
            entitlements: { tier: 'free', source: 'manual' },
          },
          now,
        ),
      ).toBe(true)
    })

    it('denies free Wanderwheel followers', () => {
      expect(
        isWanderwheelPaidUser(
          {
            roleNames: ['Customer', 'Wanderwheel Follower'],
            entitlements: { tier: 'free', source: 'manual' },
          },
          now,
        ),
      ).toBe(false)
    })

    it('allows RevenueCat-upgraded followers and lifetime followers', () => {
      expect(
        isWanderwheelPaidUser(
          {
            roleNames: ['Customer', 'Wanderwheel Follower'],
            entitlements: { tier: 'pro', source: 'revenuecat', expiresAt: future },
          },
          now,
        ),
      ).toBe(true)
      expect(
        isWanderwheelPaidUser(
          {
            roleNames: ['Customer', 'Wanderwheel Follower'],
            entitlements: { tier: 'lifetime', source: 'revenuecat' },
          },
          now,
        ),
      ).toBe(true)
    })

    it('denies lapsed RevenueCat subscribers without follower bypass', () => {
      expect(
        isWanderwheelPaidUser(
          {
            roleNames: ['Customer'],
            entitlements: { tier: 'free', source: 'revenuecat' },
          },
          now,
        ),
      ).toBe(false)
    })

    it('allows legacy paid customers and Stripe Pro customers', () => {
      expect(isWanderwheelPaidUser({ roleNames: ['Customer'] }, now)).toBe(true)
      expect(
        isWanderwheelPaidUser(
          {
            roleNames: ['Customer'],
            entitlements: { tier: 'pro', source: 'stripe' },
          },
          now,
        ),
      ).toBe(true)
    })

    it('denies explicit free non-follower customers', () => {
      expect(
        isWanderwheelPaidUser(
          {
            roleNames: ['Customer'],
            entitlements: { tier: 'free', source: 'manual' },
          },
          now,
        ),
      ).toBe(false)
    })
  })
})