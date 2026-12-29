// @vitest-environment node
import { randomUUID } from 'node:crypto'
import { getPayload } from 'payload'
import { expect, it } from 'vitest'
import config from '@/payload.config'
import { DELETE, POST } from '@/app/(payload)/api/wanderwheel/account/route'

const isolated = /^mongodb:\/\/127\.0\.0\.1:\d+\/ww_test_delete_\d+$/.test(
  process.env.DATABASE_URL ?? '',
)

it.skipIf(!isolated).each([false, true])(
  'deletes a registered follower on standalone MongoDB (with trips: %s)',
  async (withTrips) => {
    const payload = await getPayload({ config })
    expect(payload.db.transactionOptions).toBe(false)
    const password = randomUUID()
    const email = randomUUID() + '@example.com'
    const url = 'http://localhost:3000/api/wanderwheel/account'
    const admin = await payload.create({
      collection: 'users',
      data: { email: randomUUID() + '@example.com', password },
    })
    const signup = await POST(
      new Request(url, {
        method: 'POST',
        body: JSON.stringify({ plan: 'follower', email, password }),
      }),
    )
    expect(signup.status).toBe(200)
    const { token } = await payload.login({ collection: 'users', data: { email, password } })
    const follower = (
      await payload.find({
        collection: 'users',
        where: { email: { equals: email } },
        limit: 1,
        overrideAccess: true,
      })
    ).docs[0]
    const remove = (currentPassword: string) =>
      DELETE(
        new Request(url, {
          method: 'DELETE',
          headers: { authorization: 'JWT ' + token },
          body: JSON.stringify({ password: currentPassword }),
        }),
      )
    expect((await remove('wrong')).status).toBe(403)

    if (!withTrips) {
      expect((await remove(password)).status).toBe(200)
      expect(
        (await payload.count({ collection: 'users', where: { email: { equals: email } } }))
          .totalDocs,
      ).toBe(0)
      return
    }
    const { trips, stops, rides, 'trip-shares': shares } = payload.db.collections
    const objectId = () => new payload.db.connection.base.Types.ObjectId().toString()
    const ownedTripId = objectId()
    const sharedTripId = objectId()
    const unrelatedTripId = objectId()
    const now = new Date()
    const makeTrip = (id: string, creator: string, extra: Record<string, unknown> = {}) => ({
      _id: id,
      creator,
      requestKey: randomUUID(),
      digest: randomUUID(),
      revision: 1,
      body: { title: 'Test trip' },
      ...extra,
    })
    await trips.insertMany([
      makeTrip(ownedTripId, follower.id),
      makeTrip(sharedTripId, admin.id, {
        members: [{ user: follower.id, role: 'editor' }],
        inviteState: {
          version: randomUUID(),
          pending: [{ email }, { email: 'peer@example.com' }],
        },
      }),
      makeTrip(unrelatedTripId, admin.id),
    ])
    const child = (trip: string, creator: string, label: string) => ({
      trip,
      creator,
      revision: 1,
      body: { label },
      requestKey: randomUUID(),
      digest: randomUUID(),
      dayId: randomUUID(),
      at: now,
    })
    await stops.insertMany([
      child(ownedTripId, admin.id, 'other user child stop'),
      child(unrelatedTripId, admin.id, 'unrelated stop'),
    ])
    await rides.insertMany([
      child(ownedTripId, admin.id, 'other user child ride'),
      child(unrelatedTripId, admin.id, 'unrelated ride'),
    ])
    await shares.insertMany([
      {
        ...child(sharedTripId, admin.id, 'sole recipient'),
        recipients: [follower.id],
        expiresAt: new Date(Date.now() + 3600000),
      },
      {
        ...child(ownedTripId, follower.id, 'owned share'),
        recipients: [admin.id],
        expiresAt: new Date(Date.now() + 3600000),
      },
      {
        ...child(sharedTripId, admin.id, 'recipient share'),
        recipients: [follower.id, admin.id],
        expiresAt: new Date(Date.now() + 3600000),
      },
      {
        ...child(unrelatedTripId, admin.id, 'unrelated share'),
        recipients: [admin.id],
        expiresAt: new Date(Date.now() + 3600000),
      },
    ])

    const result = await remove(password)
    expect(result.status, await result.text()).toBe(200)
    expect(
      (
        await payload.count({
          collection: 'users',
          where: { email: { equals: email } },
          overrideAccess: true,
        })
      ).totalDocs,
    ).toBe(0)
    expect((await payload.findByID({ collection: 'users', id: admin.id })).id).toBe(admin.id)

    expect(await trips.countDocuments({ _id: ownedTripId })).toBe(0)
    const sharedTrip = await trips
      .findOne({ _id: sharedTripId })
      .lean<{ members: unknown[]; inviteState: { pending: { email: string }[] } }>()
    expect(sharedTrip?.members).toEqual([])
    expect(
      sharedTrip?.inviteState.pending.map((invite: { email: string }) => invite.email),
    ).toEqual(['peer@example.com'])
    expect(await trips.countDocuments({ _id: unrelatedTripId })).toBe(1)
    expect(await stops.countDocuments({ trip: ownedTripId })).toBe(0)
    expect(await rides.countDocuments({ trip: ownedTripId })).toBe(0)
    expect(await shares.countDocuments({ trip: ownedTripId })).toBe(0)
    expect(await shares.countDocuments({ trip: sharedTripId })).toBe(1)
    expect(await shares.countDocuments({ trip: sharedTripId, recipients: follower.id })).toBe(0)
    expect(await shares.countDocuments({ trip: sharedTripId, recipients: admin.id })).toBe(1)
    expect(await stops.countDocuments({ trip: unrelatedTripId })).toBe(1)
    expect(await rides.countDocuments({ trip: unrelatedTripId })).toBe(1)
    expect(await shares.countDocuments({ trip: unrelatedTripId })).toBe(1)
  },
  30000,
)
