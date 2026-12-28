// @vitest-environment node
import { expect, it } from 'vitest'
import { randomUUID } from 'node:crypto'
import { getPayload, handleEndpoints } from 'payload'
import config from '@/payload.config'
import fixture from '../../docs/wanderwheel-day.example.json'
import { defaultProgressSettings } from '@/lib/wanderwheel/schema'
import { advanceScheduledProgress } from '@/jobs/advanceWanderwheelProgress'

it.skipIf(!/^mongodb:\/\/127\.0\.0\.1:\d+\/ww_test_\w+$/.test(process.env.DATABASE_URL ?? ''))(
  'isolates GPS contributions and advances scheduled trips once',
  async () => {
    const payload = await getPayload({ config })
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
    day.date = new Date(Date.now() + 86400000).toISOString().slice(0, 10)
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

    const path = 'mobile/v1/trips/' + created.doc.id
    const gps = {
      ...defaultProgressSettings,
      mode: 'gps',
      autoUpdateDistance: true,
      autoDetectArrivals: true,
    }
    const editor = await account('Customer')
    await call(
      path + '/members',
      'PUT',
      [{ user: editor.user.id, role: 'editor' }],
      owner.token,
      200,
      '"1"',
    )
    await call(path, 'PATCH', { progressSettings: gps }, editor.token, 403, '"2"')
    await call(path, 'PATCH', { progressSettings: gps }, owner.token, 200, '"2"')
    const event = {
      clientId: randomUUID(),
      deviceId: randomUUID(),
      sequence: 1,
      distanceM: 37,
      observedAt: new Date().toISOString(),
      arrivedDayId: day.id,
    }
    const send = (value: unknown, revision: number, status = 200, token = owner.token) =>
      call(path + '/progress', 'POST', value, token, status, '"' + revision + '"')
    await send(event, 3, 403, editor.token)
    await send(event, 2, 412)
    expect(await send(event, 3)).toMatchObject({
      revision: 4,
      traveledDistanceM: 37,
      arrivedDayIds: [day.id],
    })
    expect(await send(event, 3)).toMatchObject({ revision: 4, traveledDistanceM: 37 })
    await send({ ...event, clientId: randomUUID(), deviceId: randomUUID(), sequence: 2 }, 4, 409)
    await call(
      path,
      'PATCH',
      { progressSettings: { ...gps, paused: true } },
      owner.token,
      200,
      '"4"',
    )
    await send({ ...event, clientId: randomUUID(), sequence: 2 }, 5, 409)
    const scheduled = await call(
      'trips',
      'POST',
      {
        creator: owner.user.id,
        body: {
          ...body,
          status: 'planned',
          progressSettings: {
            ...gps,
            mode: 'schedule',
            autoUpdateStatus: true,
            autoCompleteTrip: true,
          },
        },
      },
      admin.token,
      201,
    )
    const after = new Date(Date.parse(day.date) + 2 * 86400000)
    await advanceScheduledProgress(payload, after)
    await advanceScheduledProgress(payload, after)
    expect(
      await call('mobile/v1/trips/' + scheduled.doc.id, 'GET', undefined, owner.token),
    ).toMatchObject({ revision: 2, status: 'completed', traveledDistanceM: 100 })
  },
  60000,
)
