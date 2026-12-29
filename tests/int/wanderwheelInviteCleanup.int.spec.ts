// @vitest-environment node
import { randomUUID } from 'node:crypto'
import { createLocalReq, getPayload } from 'payload'
import { expect, it } from 'vitest'
import config from '@/payload.config'
import { deleteStandaloneAccount } from '@/lib/wanderwheel/deleteAccount'

const isolated = /^mongodb:\/\/127\.0\.0\.1:\d+\/ww_test_delete_\d+$/.test(
  process.env.DATABASE_URL ?? '',
)

it.skipIf(!isolated)(
  'removes an invitation even when the user has never joined a trip',
  async () => {
    const payload = await getPayload({ config })
    const password = randomUUID()
    const email = randomUUID() + '@example.com'
    const owner = await payload.create({
      collection: 'users',
      data: { email: randomUUID() + '@example.com', password },
    })
    const invited = await payload.create({ collection: 'users', data: { email, password } })
    const trips = payload.db.collections.trips
    const pending = [{ email }, { email: owner.email }]
    const trip = await trips.create({
      creator: owner.id,
      revision: 1,
      requestKey: randomUUID(),
      digest: 'digest',
      body: {},
      inviteState: { pending },
    })
    const req = await createLocalReq({ context: { deletingWanderwheelAccount: true } }, payload)
    await deleteStandaloneAccount(payload, invited.id, email, req)
    expect(await trips.findById(trip._id).lean()).toMatchObject({
      revision: 2,
      inviteState: { pending: [{ email: owner.email }] },
    })
  },
  30000,
)
