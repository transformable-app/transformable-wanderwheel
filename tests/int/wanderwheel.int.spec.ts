// @vitest-environment node
import type { MongooseAdapter } from '@payloadcms/db-mongodb'
import { expect, it } from 'vitest'
import { randomUUID } from 'node:crypto'
import { getPayload, handleEndpoints } from 'payload'
import config from '@/payload.config'
import { GET as preview } from '@/app/(payload)/api/wanderwheel/preview/[slug]/route'
import { POST as register } from '@/app/(payload)/api/wanderwheel/account/route'
import { setCached } from '@/lib/wanderwheel/cache'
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
    const planned = {
      ...data,
      autoPlan: true,
      originPoint: [-87.7, 41.89],
      clientId: randomUUID(),
      days: [day, { ...day, id: 'second', date: '2026-06-17' }],
    }
    const created = await call(root, 'POST', planned, me.token, 201)
    expect((await call(root, 'POST', planned, me.token, 201)).id).toBe(created.id)
    const first = await call(root + '/' + created.id + '/days/' + day.id)
    expect(first.timeline.map((item: { kind: string }) => item.kind)).toEqual([
      'stop',
      'trail',
      'event',
    ])
    expect(first.timeline[2].name).toBe('Jazz at Navy Pier')
    expect(first.timeline.every((item: { status: string }) => item.status === 'planned')).toBe(true)
    const second = await call(root + '/' + created.id + '/days/second')
    expect(second.timeline.map((item: { kind: string }) => item.kind)).toEqual(['stop', 'trail'])
    const drive = await call(
      root,
      'POST',
      {
        ...planned,
        clientId: randomUUID(),
        originPoint: [-90, 40],
        days: planned.days.map((d) => ({ ...d, center: [-86, 40] })),
        route: {
          type: 'LineString',
          coordinates: [
            [-90, 40],
            [-88, 42],
            [-86, 40],
          ],
        },
      },
      me.token,
      201,
    )
    const drivePath = root + '/' + drive.id
    const driveDetails = await call(drivePath)
    expect(driveDetails.days.at(-1).center).toEqual([-86, 40])
    for (const [i, d] of planned.days.entries()) {
      const expected = [
        [-89, 41],
        [-87, 41],
      ][i]
      expect(driveDetails.planningDays[i].center).toEqual(expected)
      expect((await call(drivePath + '/days/' + d.id)).timeline[0].point).toEqual(expected)
    }
    const trip = await call(root, 'POST', data, me.token, 201)
    expect(trip.slug).toMatch(/^chicago-[a-f0-9]{16}$/)
    const publicPreview = (slug: string) =>
      preview(new Request('http://localhost:3000/api/wanderwheel/preview/' + slug), {
        params: Promise.resolve({ slug }),
      })
    // Simulate a journal imported after the connection-time migration.
    const trips = (payload.db as MongooseAdapter).collections.trips
    await trips.updateOne({ _id: trip.id }, { $unset: { slug: 1 } })
    expect((await publicPreview(trip.slug)).status).toBe(404)
    const listed = await call(root)
    expect(listed.docs).toContainEqual(expect.objectContaining({ id: trip.id, slug: trip.slug }))
    expect((await trips.findById(trip.id))?.revision).toBe(trip.revision)
    const response = await publicPreview(trip.slug)
    expect(await response.json()).toEqual({
      origin: 'Philadelphia',
      destination: 'Chicago',
      scene: expect.any(Number),
      variation: expect.any(Number),
    })
    expect((await publicPreview('unknown-0123456789abcdef')).status).toBe(404)
    const duplicateTitle = await call(
      root,
      'POST',
      { ...data, clientId: randomUUID() },
      me.token,
      201,
    )
    expect(duplicateTitle.slug).not.toBe(trip.slug)
    expect((await call(root, 'POST', data, me.token, 201)).slug).toBe(trip.slug)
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
    const freeEmail = email()
    const signup = (extra = {}) =>
      register(
        new Request('http://localhost:3000/api/wanderwheel/account', {
          method: 'POST',
          body: JSON.stringify({ plan: 'follower', email: freeEmail, password, ...extra }),
        }),
      )
    expect((await signup({ roles: [admin.id] })).status).toBe(400)
    expect((await signup()).status).toBe(200)
    expect((await signup()).status).toBe(409)
    const follower = await payload.login({
      collection: 'users',
      data: { email: freeEmail, password },
    })
    expect(follower.user?.roleNames?.sort()).toEqual(['Customer', 'Wanderwheel Follower'])
    const followerId = follower.user!.id
    expect(await call(root, 'GET', undefined, follower.token)).toMatchObject({
      docs: [],
      followerId,
    })
    await call(root, 'POST', data, follower.token, 403)
    await call(path, 'GET', undefined, follower.token, 404)
    await call(path + '/members', 'PUT', [{ user: followerId, role: 'editor' }], me.token, 422)
    await call(path + '/members', 'PUT', [
      { user: other.user.id, role: 'viewer' },
      { user: followerId, role: 'viewer' },
    ])
    expect((await call(path, 'GET', undefined, follower.token)).myRole).toBe('viewer')
    expect((await call(root, 'GET', undefined, follower.token)).docs).toHaveLength(1)
    await call(path + '/stops', 'POST', entry, follower.token, 403)
    await call(path + '/members', 'PUT', [], follower.token, 403)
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
    expect(created.doc.slug).toMatch(/^chicago-[a-f0-9]{16}$/)
    expect(created.doc.revision).toBe(1)
    const trip = { id: created.doc.id }

    // The trip stays fully usable through the mobile API.
    await call('mobile/v1/trips/' + trip.id, 'GET', undefined, owner.token)

    // Admin edits bump the revision so a stale mobile client cannot overwrite them.
    const edited = await call(
      'trips/' + trip.id,
      'PATCH',
      { body: { ...body, title: 'Chicago Revised' }, slug: 'attempted-change' },
      admin.token,
    )
    expect(edited.doc.revision).toBe(2)
    expect(edited.doc.slug).toBe(created.doc.slug)
    await call('mobile/v1/trips/' + trip.id, 'PATCH', {}, owner.token, 412, '"1"')
    await call(
      'mobile/v1/trips/' + trip.id,
      'PATCH',
      { title: 'Chicago Again' },
      owner.token,
      200,
      '"2"',
    )

    // Non-admins cannot manage trips through the admin API.
    await call('trips', 'POST', { creator: owner.user.id, body }, owner.token, 403)
    await call('trips/' + trip.id, 'PATCH', { body }, owner.token, 403)
    await call('trips/' + trip.id, 'DELETE', undefined, owner.token, 403)

    // Run the dashboard sequence with a cold itinerary and no external providers.
    const future = { ...day, date: '2099-06-16', center: [-85, 42] as [number, number] }
    const futureTrip = await call(
      'trips',
      'POST',
      { creator: owner.user.id, body: { ...body, originPoint: [-85.1, 42], days: [future] } },
      admin.token,
      201,
    )
    const futureId = futureTrip.doc.id
    for (const kind of ['trails-v2', 'utilities-v3', 'lodging-v2'])
      await setCached(payload, 'osm:' + kind + ':-85.00,42.00:r25', 'osm', true, 600)
    const routine = 'wanderwheel/run-discovery'
    const publish = routine + '?publish=' + futureId
    await call(publish, 'POST', {}, owner.token, 403)
    const summaryURL = routine + '?summary=1'
    await call(summaryURL, 'POST', {}, owner.token, 403)
    const baseline = await call(summaryURL, 'POST', {})
    const prepared = await call(routine + '?start=1&prepare=1', 'POST', {})
    expect(prepared.tripIds).toContain(futureId)
    expect(prepared.jobIds.length).toBeGreaterThan(0)
    expect(await call(publish + '&seed=1', 'POST', {})).toEqual({ added: 2, updated: 0 })
    for (const jobId of prepared.jobIds) await call(routine + '?job=' + jobId, 'POST', {})
    const afterRun = await call(summaryURL, 'POST', {})
    expect(Object.keys(afterRun.revisions)).toHaveLength(Object.keys(baseline.revisions).length + 2)
    expect(afterRun.counts.openRides).toBe(baseline.counts.openRides + 1)
    expect(afterRun.queue.processing).toBe(0)
    let job = await call(routine + '?start=1', 'POST', {})
    expect(job.tripIds).toContain(futureId)
    for (let i = 0; i < 20 && job.status === 'success'; i++) job = await call(routine, 'POST', {})
    expect(job.status).toBe('done')
    expect(await call(publish, 'POST', {})).toEqual({ added: 0, updated: 0 })
    const timeline = () =>
      call('mobile/v1/trips/' + futureId + '/days/' + day.id, 'GET', undefined, owner.token)
    const initial = await timeline()
    expect(initial.timeline).toHaveLength(2)
    await call(
      'mobile/v1/trips/' + futureId + '/stops/' + initial.timeline[0].id,
      'PATCH',
      { note: 'Keep this stop' },
      owner.token,
      200,
      '"1"',
    )
    for (const kind of ['stop', 'trail', 'event'] as const) {
      await payload.create({
        collection: 'discoveries',
        data: {
          title: 'Nearby ' + kind,
          kind,
          point: future.center,
          timeZone: day.timeZone,
          _status: 'published',
          ...(kind === 'event'
            ? { startsAt: '2099-06-17T00:00:00Z', endsAt: '2099-06-17T01:00:00Z' }
            : {}),
          ...(kind === 'trail' ? { difficulty: 'easy', distanceM: 4000, gainM: 12 } : {}),
        },
      })
    }
    await payload.jobs.queue({
      task: 'enrichWanderwheelTrip',
      input: { tripId: futureId, publishPlan: true },
    })
    expect((await call(routine, 'POST', {})).status).toBe('success')
    expect((await timeline()).timeline[1].name).toBe('Nearby trail')
    expect(await call(publish, 'POST', {})).toEqual({ added: 0, updated: 0 })
    expect((await timeline()).timeline).toMatchObject([
      { note: 'Keep this stop', authorId: owner.user.id },
      { name: 'Nearby trail', revision: 2, authorId: owner.user.id },
      { name: 'Nearby event', status: 'planned', authorId: owner.user.id },
    ])

    // Simulate a previously generated destination-only trip, then run discovery
    // again with the real road geometry. Both generated slots should move.
    const oldTrip = await call(
      'trips',
      'POST',
      { creator: owner.user.id, body: { ...body, originPoint: [-85.1, 42], days: [future] } },
      admin.token,
      201,
    )
    const repair = routine + '?publish=' + oldTrip.doc.id
    expect(await call(repair, 'POST', {})).toEqual({ added: 3, updated: 0 })
    const corrected = {
      ...body,
      originPoint: [-89, 42],
      days: [future],
      route: {
        type: 'LineString',
        coordinates: [
          [-89, 42],
          [-87, 44],
          [-85, 42],
        ],
      },
    }
    await call('trips/' + oldTrip.doc.id, 'PATCH', { body: corrected })
    await payload.create({
      collection: 'discoveries',
      data: {
        title: 'Midway overlook',
        kind: 'stop',
        point: [-87, 44],
        timeZone: day.timeZone,
        _status: 'published',
      },
    })
    expect(await call(repair, 'POST', {})).toEqual({ added: 0, updated: 2 })
    const repaired = await call(
      'mobile/v1/trips/' + oldTrip.doc.id + '/days/' + day.id,
      'GET',
      undefined,
      owner.token,
    )
    expect(repaired.timeline[0]).toMatchObject({
      name: 'Midway overlook',
      point: [-87, 44],
      revision: 2,
    })
    expect(await call(repair, 'POST', {})).toEqual({ added: 0, updated: 0 })

    const labeled = await call('mobile/v1/trips/' + oldTrip.doc.id, 'GET', undefined, owner.token)
    expect(labeled.planningDays[0].label).toBe('Day 1 via Midway overlook')
    const remove = 'wanderwheel/admin/delete'
    const selection = {
      collection: 'stops',
      ids: repaired.timeline.slice(0, 2).map((p: { id: string }) => p.id),
    }
    const linked = await call(
      'mobile/v1/trips/' + oldTrip.doc.id + '/rides',
      'POST',
      {
        clientId: randomUUID(),
        dayId: day.id,
        stopId: selection.ids[1],
        name: 'Saved ride',
        source: 'manual',
        durationS: 1200,
        distanceM: 3000,
        startedAt: '2099-06-16T16:00:00Z',
      },
      owner.token,
      201,
    )
    await call(remove, 'POST', selection, owner.token, 403)
    await call(remove, 'POST', { collection: 'users', ids: [owner.user.id] }, admin.token, 400)
    await call(remove, 'POST', { collection: 'stops', ids: [] }, admin.token, 400)
    await call('stops/' + selection.ids[0], 'DELETE', undefined, admin.token, 403)
    expect(await call(remove, 'POST', selection)).toEqual({ deleted: 2, failed: 0 })
    const remaining = await call(
      'mobile/v1/trips/' + oldTrip.doc.id + '/logbook',
      'GET',
      undefined,
      owner.token,
    )
    expect(remaining.docs[0]).toMatchObject({ id: linked.id, name: 'Saved ride' })
    expect(remaining.docs[0].stopId).toBeUndefined()
    expect(await call(remove, 'POST', { collection: 'rides', ids: [linked.id] })).toEqual({
      deleted: 1,
      failed: 0,
    })
    const share = await payload.create({
      collection: 'trip-shares',
      data: {
        creator: owner.user.id,
        trip: trip.id,
        body: { point: [-85, 42] },
        revision: 1,
        recipients: [admin.user.id],
        expiresAt: new Date(Date.now() + 60000).toISOString(),
      },
    })
    expect((await call('trip-shares/' + share.id)).body).toBeUndefined()
    expect(await call(remove, 'POST', { collection: 'trip-shares', ids: [share.id] })).toEqual({
      deleted: 1,
      failed: 0,
    })
    await setCached(payload, 'sample-delete', 'osm', true, 600)
    expect(
      (await call(remove, 'POST', { collection: 'wanderwheel-cache', clear: true })).deleted,
    ).toBeGreaterThan(0)
    expect((await payload.count({ collection: 'wanderwheel-cache' })).totalDocs).toBe(0)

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
