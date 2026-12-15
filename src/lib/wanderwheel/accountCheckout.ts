import { createHmac, timingSafeEqual } from 'node:crypto'
import { z } from 'zod'
import { getConfiguredPublicSiteURL } from '@/utilities/getURL'

export function checkoutConfig() {
  const link = process.env.WANDERWHEEL_STRIPE_PAYMENT_LINK
  const id = process.env.WANDERWHEEL_STRIPE_PAYMENT_LINK_ID
  const secret = process.env.STRIPE_WEBHOOKS_SIGNING_SECRET
  const site = getConfiguredPublicSiteURL()
  if (
    !link ||
    !/^https:\/\/buy\.stripe\.com\/(test_)?[a-zA-Z0-9]+$/.test(link) ||
    !id?.match(/^plink_[a-zA-Z0-9]+$/) ||
    !secret?.match(/^whsec_.+/) ||
    !site ||
    !process.env.SMTP_HOST ||
    !process.env.SMTP_FROM_ADDRESS ||
    !process.env.PAYLOAD_SECRET
  )
    return null
  return { link, id, secret, site }
}

function matches(value: string, expected: Buffer) {
  return /^[a-f0-9]{64}$/.test(value) && timingSafeEqual(Buffer.from(value, 'hex'), expected)
}

export function verifyStripe(raw: string, signature: string, secret: string) {
  const parts = signature.split(',').map((s) => s.trim())
  const timestamp = parts.find((s) => s.startsWith('t='))?.slice(2)
  if (
    !timestamp ||
    !/^\d+$/.test(timestamp) ||
    Math.abs(Date.now() / 1000 - Number(timestamp)) > 300
  )
    return false
  const digest = createHmac('sha256', secret)
    .update(timestamp + '.' + raw)
    .digest()
  return parts.some((s) => s.startsWith('v1=') && matches(s.slice(3), digest))
}

export function paidEmail(event: unknown, linkId: string) {
  const parsed = z
    .object({
      type: z.enum(['checkout.session.completed', 'checkout.session.async_payment_succeeded']),
      data: z.object({
        object: z.object({
          object: z.literal('checkout.session'),
          payment_link: z.literal(linkId),
          payment_status: z.literal('paid'),
          amount_total: z.number().positive(),
          customer_details: z.object({ email: z.string().email() }),
        }),
      }),
    })
    .safeParse(event)
  return parsed.success ? parsed.data.data.object.customer_details.email.toLowerCase() : null
}

// Only the checkout mailbox receives the capability to create this Customer.
function signInvite(data: string, secret: string) {
  return createHmac('sha256', secret)
    .update('wanderwheel-account-v1:' + data)
    .digest()
}
export function accountInvite(email: string, secret: string) {
  const data = Buffer.from(JSON.stringify({ email, expires: Date.now() + 86400000 })).toString(
    'base64url',
  )
  return data + '.' + signInvite(data, secret).toString('hex')
}
export function inviteEmail(token: string, secret: string) {
  const [data, mac, ...extra] = token.split('.')
  if (!data || !mac || extra.length || !matches(mac, signInvite(data, secret))) return null
  const { email, expires } = JSON.parse(Buffer.from(data, 'base64url').toString())
  return expires > Date.now() ? String(email) : null
}
