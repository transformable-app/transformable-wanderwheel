// @vitest-environment node
import { beforeEach, expect, it, vi } from 'vitest'
import { DELETE } from '@/app/(payload)/api/wanderwheel/account/route'

const api = vi.hoisted(() => ({
  auth: vi.fn(),
  login: vi.fn(),
  find: vi.fn(async () => ({ docs: [] })),
  update: vi.fn(),
  delete: vi.fn(),
  rollback: vi.fn(),
  commit: vi.fn(),
  initTransaction: vi.fn(async () => true),
}))
vi.mock('@payload-config', () => ({ default: {} }))
vi.mock('payload', () => ({
  getPayload: async () => api,
  createLocalReq: async (opts: unknown) => opts,
  initTransaction: api.initTransaction,
  killTransaction: api.rollback,
  commitTransaction: api.commit,
}))

const user = {
  id: 'owner',
  collection: 'users',
  email: 'review@example.com',
  roleNames: ['Customer', 'Wanderwheel Follower'],
}
const remove = (body = { password: 'test' }) =>
  DELETE(
    new Request('https://example.com/api/wanderwheel/account', {
      method: 'DELETE',
      body: JSON.stringify(body),
    }),
  )

beforeEach(() => {
  vi.resetAllMocks()
  api.auth.mockResolvedValue({ user })
  api.login.mockResolvedValue({ user })
  api.delete.mockResolvedValue({ errors: [] })
})

it('requires authentication and a verified password for deletable customer roles', async () => {
  api.auth.mockResolvedValueOnce({ user: null })
  expect((await remove()).status).toBe(401)
  expect((await remove({ password: '' })).status).toBe(400)
  api.login
    .mockRejectedValueOnce(new Error())
    .mockResolvedValueOnce({ user: { ...user, id: 'other' } })
    .mockResolvedValueOnce({ user: { ...user, roleNames: ['Admin'] } })
    .mockResolvedValueOnce({ user: { ...user, roleNames: ['Customer', 'Admin'] } })
  for (let i = 0; i < 4; i++) expect((await remove()).status).toBe(403)
  expect(api.delete).not.toHaveBeenCalled()
})

it('removes owned journal data, membership links, and the user inside a transaction', async () => {
  api.find
    .mockResolvedValueOnce({
      docs: [
        {
          id: 'trip-shared',
          members: [{ user: user.id, role: 'editor' }],
          inviteState: {
            version: 'old',
            pending: [
              { email: user.email, hash: 'deleted-invite' },
              { email: 'peer@example.com', hash: 'peer-invite' },
            ],
          },
        },
      ],
    } as never)
    .mockResolvedValueOnce({
      docs: [{ id: 'share-1', recipients: [user.id, 'peer'], revision: 2 }],
    } as never)

  expect((await remove()).status).toBe(200)

  expect(api.update).toHaveBeenCalledWith(
    expect.objectContaining({
      collection: 'trips',
      id: 'trip-shared',
      data: {
        members: [],
        inviteState: {
          version: expect.any(String),
          pending: [{ email: 'peer@example.com', hash: 'peer-invite' }],
        },
      },
    }),
  )
  expect(api.update).toHaveBeenCalledWith(
    expect.objectContaining({
      collection: 'trip-shares',
      id: 'share-1',
      data: { recipients: ['peer'], revision: 3 },
    }),
  )

  const bulkDeletes = api.delete.mock.calls.filter(
    ([arg]) => arg.collection && arg.collection !== 'users',
  )
  expect(bulkDeletes.map(([arg]) => [arg.collection, arg.where])).toEqual([
    ['trip-shares', { creator: { equals: user.id } }],
    ['rides', { creator: { equals: user.id } }],
    ['stops', { creator: { equals: user.id } }],
    ['trips', { creator: { equals: user.id } }],
  ])
  expect(api.delete).toHaveBeenCalledWith(
    expect.objectContaining({ collection: 'users', id: user.id }),
  )
  expect(api.commit).toHaveBeenCalledOnce()
})

it('fails closed when a transaction cannot be started', async () => {
  api.initTransaction.mockResolvedValueOnce(false)
  expect((await remove()).status).toBe(503)
  expect(api.delete).not.toHaveBeenCalled()
})

it('rolls back when a bulk delete reports errors', async () => {
  api.delete.mockResolvedValueOnce({ errors: [{}] })
  expect((await remove()).status).toBe(500)
  expect(api.rollback).toHaveBeenCalledOnce()
})
