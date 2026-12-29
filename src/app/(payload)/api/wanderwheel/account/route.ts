import config from '@payload-config'
import {
  commitTransaction,
  createLocalReq,
  getPayload,
  initTransaction,
  killTransaction,
} from 'payload'
import { z } from 'zod'
import { checkoutConfig, inviteEmail } from '@/lib/wanderwheel/accountCheckout'
import {
  canSelfDeleteWanderwheelAccount,
  deleteWanderwheelAccountData,
  deleteStandaloneAccount,
} from '@/lib/wanderwheel/deleteAccount'

export async function GET() {
  const settings = checkoutConfig()
  if (!settings) return new Response(null, { status: 503 })
  const payload = await getPayload({ config })
  if (!(await payload.count({ collection: 'users', overrideAccess: true })).totalDocs)
    return new Response(null, { status: 503 })
  return Response.json({ url: settings.link }, { headers: { 'Cache-Control': 'no-store' } })
}

export async function OPTIONS() {
  return new Response(null, {
    status: 204,
    headers: { Allow: 'GET, POST, DELETE, OPTIONS' },
  })
}

export async function POST(request: Request) {
  const password = z.string().min(12).max(128)
  const body = z
    .union([
      z.strictObject({
        plan: z.literal('follower'),
        email: z.string().trim().email().max(254).toLowerCase(),
        password,
        name: z.string().trim().max(100).optional(),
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
      name: free && 'name' in body.data ? body.data.name : undefined,
      roles: roleIDs,
      entitlements: {
        tier: free ? 'free' : 'pro',
        source: free ? 'manual' : 'stripe',
      },
    },
  })
  return Response.json({ email })
}

export async function DELETE(request: Request) {
  const payload = await getPayload({ config })
  const { user } = await payload.auth({ headers: request.headers })
  if (!user || user.collection !== 'users')
    return Response.json({ error: 'Please sign in again.' }, { status: 401 })

  const body = z
    .strictObject({ password: z.string().min(1).max(1024) })
    .safeParse(await request.json().catch(() => null))
  if (!body.success)
    return Response.json({ error: 'Enter your current password.' }, { status: 400 })

  const login = await payload
    .login({
      collection: 'users',
      data: { email: user.email, password: body.data.password },
      overrideAccess: false,
      depth: 0,
    })
    .catch(() => null)
  if (login?.user?.id !== user.id)
    return Response.json(
      { error: 'Unable to verify your password. Please try again.' },
      { status: 403 },
    )
  if (!canSelfDeleteWanderwheelAccount(login.user))
    return Response.json(
      { error: 'Contact your server administrator to remove a staff account.' },
      { status: 403 },
    )

  const req = await createLocalReq({ user, context: { deletingWanderwheelAccount: true } }, payload)
  const transaction = await initTransaction(req)
  try {
    if (!transaction) {
      // Payload's Mongo adapter sets transactionOptions to false on standalone
      // connections. An unexplained transaction failure must still fail closed.
      const options: unknown = payload.db?.transactionOptions
      if (options === false && !(await req.transactionID)) {
        delete req.transactionID
        await deleteStandaloneAccount(payload, user.id, login.user.email, req)
        return Response.json({ ok: true })
      }
      return Response.json(
        { error: 'Account deletion is temporarily unavailable. Please try again.' },
        { status: 503 },
      )
    }
    await deleteWanderwheelAccountData(payload, user.id, req)
    await commitTransaction(req)
    return Response.json({ ok: true })
  } catch {
    if (transaction) await killTransaction(req)
    return Response.json({ error: 'Account deletion failed. Please try again.' }, { status: 500 })
  }
}
