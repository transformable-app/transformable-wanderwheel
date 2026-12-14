// @vitest-environment node
import type { MongooseAdapter } from '@payloadcms/db-mongodb'
import { expect, it } from 'vitest'
import { randomUUID } from 'node:crypto'
import { getPayload, handleEndpoints } from 'payload'
import config from '@/payload.config'
import { seedJournal } from '../../scripts/wanderwheel-demo'
import fixture from '../../docs/wanderwheel-day.example.json'

const usesTestDatabase = /^mongodb:\/\/127\.0\.0\.1:\d+\/ww_test_\w+$/.test(
  process.env.DATABASE_URL ?? '',
)

it.skipIf(!usesTestDatabase)(
  'isolates journals and reconciles the Chicago day',
  async () => {
    const payload = await getPayload({ config })
    await payload.create({
      collection: 'discoveries',
      data: {
        title: 'The Loop',
        kind: 'stop',
        point: [-87.63, 41.89],
        timeZone: 'America/Chicago',
        _status: 'published',
      },
    })
    const password = randomUUID()
    const email = () => randomUUID() + '@example.com'
    await payload.create({ collection: 'users', data: { email: email(), password } })
    const customer =
      (await payload.find({ collection: 'roles', where: { name: { equals: 'Customer' } } }))
        .docs[0] ?? (await payload.create({ collection: 'roles', data: { name: 'Customer' } }))
    async function account() {
      const user = await payload.create({
        collection: 'users',
        data: { email: email(), password, roles: [customer.id] },
      })
      const { token } = await payload.login({
        collection: 'users',
        data: { email: user.email, password },
      })
      return { user, token }
    }
    const me = await account(),
      other = await account()
    const call = async (
      path: string,
      method = 'GET',
      body?: unknown,
      token = me.token,
      status = 200,
    ) => {
      const response = await handleEndpoints({
        config,
        request: new Request('http://localhost:3000/api/' + path, {
          method,
          headers: {
            authorization: 'JWT ' + token,
            'content-type': 'application/json',
            'if-match': '"1"',
          },
          body: body ? JSON.stringify(body) : undefined,
        }),
      })
      const result = response.status === 204 ? null : await response.json()
      expect(response.status, JSON.stringify(result)).toBe(status)
      return result
    }
    const admin = (
      await payload.find({ collection: 'roles', where: { name: { equals: 'Admin' } } })
    ).docs[0]
    await call('users/' + me.user.id, 'PATCH', { roles: [admin.id], roleNames: ['Admin'] })
    expect((await payload.findByID({ collection: 'users', id: me.user.id })).roleNames).toEqual([
      'Customer',
    ])
    const root = 'mobile/v1/trips'
    const demo = await seedJournal(payload, me.token!)
    expect(await seedJournal(payload, me.token!)).toBe(demo)
    const chicago = await call(root + '/' + demo + '/days/day-chicago')
    expect(chicago.timeline.map((item: { name: string }) => item.name)).toEqual(
      fixture.timeline.map((item) => item.name),
    )
    expect(chicago.nearby.map((item: { name: string }) => item.name)).toContain('Jazz at Navy Pier')
    const { number: _number, ...day } = fixture.day
    const data = {
      clientId: randomUUID(),
      title: 'Chicago',
      origin: 'Philadelphia',
      originPoint: [-75, 40],
      days: [day],
      currentDayId: day.id,
      plannedDistanceM: 100,
      traveledDistanceM: 0,
      status: 'active',
    }
    const trip = await call(root, 'POST', data, me.token, 201)
    const path = root + '/' + trip.id
    await call(path, 'GET', undefined, other.token, 404)
    await call('trips/' + trip.id, 'GET', undefined, me.token, 403)
    const entry = {
      clientId: randomUUID(),
      dayId: day.id,
      name: 'Riverfront',
      kind: 'trail',
      scheduledAt: '2026-06-16T15:30:00Z',
    }
    const stop = await call(path + '/stops', 'POST', entry, me.token, 201)
    const ride = {
      clientId: randomUUID(),
      dayId: day.id,
      stopId: stop.id,
      name: 'Riverfront',
      source: 'timer',
      durationS: 1200,
      distanceM: 4023,
      startedAt: entry.scheduledAt,
    }
    for (let i = 0; i < 2; i++) await call(path + '/rides', 'POST', ride, me.token, 201)
    await call(path + '/rides', 'POST', { ...ride, distanceM: 500 }, me.token, 409)
    expect((await call(path + '/logbook')).rideCount).toBe(1)
    const today = await call(path + '/days/' + day.id)
    expect(today.timeline[0].status).toBe('logged')
    expect(today.nearby).toHaveLength(2)
    expect(today.nearbyStatus).toBe('ok')
    await call(path + '/stops/' + stop.id, 'PATCH', { note: 'Saved' })
    await call(path + '/stops/' + stop.id, 'PATCH', { note: 'Conflict' }, me.token, 412)
    await call(path + '/members', 'PUT', [{ user: other.user.id, role: 'viewer' }])
    await call(path, 'GET', undefined, other.token)
    await call(path + '/rides', 'POST', ride, other.token, 403)
    if (process.env.WANDERWHEEL_SHARING === 'true') {
      const session = await call(
        path + '/shares',
        'POST',
        { recipients: [other.user.id], durationMinutes: 60 },
        me.token,
        201,
      )
      const share = path + '/shares/' + session.id
      await call(share + '/location', 'PUT', {
        point: day.center,
        observedAt: new Date().toISOString(),
      })
      expect((await call(share + '/location', 'GET', undefined, other.token)).location).toEqual(
        day.center,
      )
      await call(share, 'DELETE', undefined, me.token, 204)
      await call(share + '/location', 'GET', undefined, other.token, 404)
    }
  },
  30000,
)

it.skipIf(!usesTestDatabase)(
  'lets admins manage trips through the admin API',
  async () => {
    const payload = await getPayload({ config })
    const db = (payload.db as MongooseAdapter).collections
    const roleID = async (name: string) =>
      (
        (await payload.find({ collection: 'roles', where: { name: { equals: name } } })).docs[0] ??
        (await payload.create({ collection: 'roles', data: { name } }))
      ).id
    const account = async (role: string) => {
      const password = randomUUID()
      const user = await payload.create({
        collection: 'users',
        data: { email: randomUUID() + '@example.com', password, roles: [await roleID(role)] },
      })
      const { token } = await payload.login({
        collection: 'users',
        data: { email: user.email, password },
      })
      return { user, token: token! }
    }
    const admin = await account('Admin')
    const owner = await account('Customer')
    const call = async (
      path: string,
      method = 'GET',
      body?: unknown,
      token = admin.token,
      status = 200,
      ifMatch?: string,
    ) => {
      const response = await handleEndpoints({
        config,
        request: new Request('http://localhost:3000/api/' + path, {
          method,
          headers: {
            authorization: 'JWT ' + token,
            'content-type': 'application/json',
            ...(ifMatch ? { 'if-match': ifMatch } : {}),
          },
          body: body === undefined ? undefined : JSON.stringify(body),
        }),
      })
      const result = response.status === 204 ? null : await response.json()
      expect(response.status, JSON.stringify(result)).toBe(status)
      return result
    }

    // Admins create trips on behalf of users; internal idempotency keys are assigned automatically.
    const { number: _number, ...day } = fixture.day
    const body = {
      title: 'Chicago',
      origin: 'Philadelphia',
      originPoint: [-75, 40],
      days: [day],
      currentDayId: day.id,
      plannedDistanceM: 100,
      traveledDistanceM: 0,
      status: 'active',
    }
    const created = await call('trips', 'POST', { creator: owner.user.id, body }, admin.token, 201)
    expect(created.doc.requestKey).toMatch(/^admin-[0-9a-f-]{36}$/)
    expect(created.doc.digest).toBeTruthy()
    expect(created.doc.revision).toBe(1)
    const trip = { id: created.doc.id }

    // The trip stays fully usable through the mobile API.
    await call('mobile/v1/trips/' + trip.id, 'GET', undefined, owner.token)

    // Admin edits bump the revision so a stale mobile client cannot overwrite them.
    const edited = await call(
      'trips/' + trip.id,
      'PATCH',
      { body: { ...body, title: 'Chicago Revised' } },
      admin.token,
    )
    expect(edited.doc.revision).toBe(2)
    await call('mobile/v1/trips/' + trip.id, 'PATCH', {}, owner.token, 412, '"1"')
    await call('mobile/v1/trips/' + trip.id, 'PATCH', { title: 'Chicago Again' }, owner.token, 200, '"2"')

    // Non-admins cannot manage trips through the admin API.
    await call('trips', 'POST', { creator: owner.user.id, body }, owner.token, 403)
    await call('trips/' + trip.id, 'PATCH', { body }, owner.token, 403)
    await call('trips/' + trip.id, 'DELETE', undefined, owner.token, 403)

    // Deleting a trip cascades to its journal entries and shares.
    const entry = {
      trip: trip.id,
      creator: owner.user.id,
      revision: 1,
      body: {},
      requestKey: randomUUID(),
      digest: 'digest',
      dayId: day.id,
      at: new Date(),
    }
    await db.stops.insertOne(entry)
    await db.rides.insertOne({ ...entry, requestKey: randomUUID() })
    await db['trip-shares'].insertOne({
      ...entry,
      requestKey: randomUUID(),
      recipients: [owner.user.id],
      expiresAt: new Date(Date.now() + 3600000),
    })
    const deleted = await call('trips/' + trip.id, 'DELETE')
    expect(deleted.doc.id).toBe(trip.id)
    for (const collection of ['stops', 'rides', 'trip-shares'] as const) {
      expect(await db[collection].countDocuments({ trip: trip.id })).toBe(0)
    }
  },
  30000,
)
