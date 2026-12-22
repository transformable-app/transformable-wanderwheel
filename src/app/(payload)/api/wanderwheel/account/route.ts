import config from '@payload-config'
import { getPayload } from 'payload'
import { z } from 'zod'
import { checkoutConfig, inviteEmail } from '@/lib/wanderwheel/accountCheckout'

export async function GET() {
  const settings = checkoutConfig()
  if (!settings) return new Response(null, { status: 503 })
  const payload = await getPayload({ config })
  if (!(await payload.count({ collection: 'users', overrideAccess: true })).totalDocs)
    return new Response(null, { status: 503 })
  return Response.json({ url: settings.link }, { headers: { 'Cache-Control': 'no-store' } })
}

export async function POST(request: Request) {
  const password = z.string().min(12).max(128)
  const body = z
    .union([
      z.strictObject({
        plan: z.literal('follower'),
        email: z.string().trim().email().max(254).toLowerCase(),
        password,
      }),
      z.object({ invite: z.string().max(2048), password }),
    ])
    .safeParse(await request.json().catch(() => null))
  if (!body.success) return new Response(null, { status: 400 })
  const payload = await getPayload({ config })
  const free = 'plan' in body.data
  const email =
    'invite' in body.data ? inviteEmail(body.data.invite, payload.secret) : body.data.email
  if (!email) return new Response(null, { status: 403 })
  const roles = await payload.find({
    collection: 'roles',
    where: { name: { equals: 'Customer' } },
    limit: 1,
    depth: 0,
    overrideAccess: true,
  })
  const customer = roles.docs[0]
  if (!customer || !(await payload.count({ collection: 'users', overrideAccess: true })).totalDocs)
    return new Response(null, { status: 503 })
  if (
    (
      await payload.count({
        collection: 'users',
        where: { email: { equals: email } },
        overrideAccess: true,
      })
    ).totalDocs
  )
    return new Response(null, { status: 409 })
  // All public registrations must be Customers so they cannot access the admin panel.
  const roleIDs = [customer.id]
  if (free) {
    const follower = await payload.find({
      collection: 'roles',
      where: { name: { equals: 'Wanderwheel Follower' } },
      limit: 1,
      depth: 0,
      overrideAccess: true,
    })
    if (!follower.docs[0]) return new Response(null, { status: 503 })
    roleIDs.push(follower.docs[0].id)
  }
  await payload.create({
    collection: 'users',
    context: { wanderwheelSignup: true },
    overrideAccess: true,
    data: {
      email,
      password: body.data.password,
      roles: roleIDs,
      entitlements: {
        tier: free ? 'free' : 'pro',
        source: free ? 'manual' : 'stripe',
      },
    },
  })
  return Response.json({ email })
}
