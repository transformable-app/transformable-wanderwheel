import { createHmac } from 'node:crypto'
import { afterEach, expect, it, vi } from 'vitest'
import {
  accountInvite,
  inviteEmail,
  paidEmail,
  verifyStripe,
} from '@/lib/wanderwheel/accountCheckout'

afterEach(() => {
  vi.useRealTimers()
})

it('verifies the original signed Stripe body and timestamp', () => {
  const time = Math.floor(Date.now() / 1000)
  const raw = '{"type":"checkout.session.completed"}'
  const mac = createHmac('sha256', 'test')
    .update(time + '.' + raw)
    .digest('hex')
  const sig = 't=' + time + ',v1=' + mac
  expect(verifyStripe(raw, sig, 'test')).toBe(true)
  expect(verifyStripe(raw + ' ', sig, 'test')).toBe(false)
  expect(verifyStripe(raw, sig, 'other')).toBe(false)
  vi.useFakeTimers()
  vi.advanceTimersByTime(301000)
  expect(verifyStripe(raw, sig, 'test')).toBe(false)
})

it('only accepts paid sessions for the account Payment Link', () => {
  const object = {
    object: 'checkout.session',
    payment_link: 'plink_abc',
    payment_status: 'paid',
    amount_total: 100,
    customer_details: { email: 'Traveler@example.com' },
  }
  const event = { type: 'checkout.session.completed', data: { object } }
  expect(paidEmail(event, 'plink_abc')).toBe('traveler@example.com')
  expect(paidEmail(event, 'plink_other')).toBeNull()
  expect(
    paidEmail({ ...event, type: 'checkout.session.async_payment_succeeded' }, 'plink_abc'),
  ).toBe('traveler@example.com')
  object.payment_status = 'unpaid'
  expect(paidEmail(event, 'plink_abc')).toBeNull()
})

it('binds account setup to the paid email for 24 hours', () => {
  vi.useFakeTimers()
  const token = accountInvite('guest@example.com', 'secret')
  expect(inviteEmail(token, 'secret')).toBe('guest@example.com')
  expect(inviteEmail('x' + token, 'secret')).toBeNull()
  expect(inviteEmail(token, 'wrong')).toBeNull()
  vi.advanceTimersByTime(86400000)
  expect(inviteEmail(token, 'secret')).toBeNull()
})
