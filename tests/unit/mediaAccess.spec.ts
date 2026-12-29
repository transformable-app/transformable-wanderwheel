import { describe, expect, it } from 'vitest'
import { Media } from '@/collections/Media'
import { videoContainer } from '../helpers/mediaFixtures'

import type { AccessArgs as MediaAccessArgs } from 'payload'

const jpeg = Buffer.from(
  '/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCAABAAEDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAb/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFQEBAQAAAAAAAAAAAAAAAAAAAAX/xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oADAMBAAIRAxEAPwCdABmX/9k=',
  'base64',
)

const minimalMp4 = videoContainer(5)

const futureExpires = () => new Date(Date.now() + 86_400_000).toISOString()

type CreateAccessContext = Partial<MediaAccessArgs['req']> & {
  payload?: MediaAccessArgs['req']['payload']
}

const canCreate = async (
  user: MediaAccessArgs['req']['user'],
  data?: Buffer,
  mimetype?: string,
  extraReq: CreateAccessContext = {},
) => {
  const access = Media.access?.create
  if (typeof access !== 'function') throw new Error('Media create access must be a function')

  return access({
    req: {
      user,
      file: data ? { data, mimetype: mimetype ?? 'image/jpeg' } : undefined,
      ...extraReq,
    },
  } as MediaAccessArgs)
}

const canCreatePost = (
  user: MediaAccessArgs['req']['user'],
  data?: Buffer,
  mimetype?: string,
  extraReq: CreateAccessContext = {},
) =>
  canCreate(user, data, mimetype, {
    method: 'POST',
    routeParams: { collection: 'media' },
    ...extraReq,
  })

const canUpdateOrDelete = async (
  operation: 'update' | 'delete',
  user: MediaAccessArgs['req']['user'],
) => {
  const access = Media.access?.[operation]
  if (typeof access !== 'function') throw new Error(`Media ${operation} access must be a function`)

  return access({ req: { user } } as MediaAccessArgs)
}

describe('Media access', () => {
  const proCustomer = {
    id: 'pro-customer',
    roleNames: ['Customer'],
    entitlements: { tier: 'pro', expiresAt: futureExpires() },
  } as MediaAccessArgs['req']['user']

  const lifetimeCustomer = {
    id: 'lifetime-customer',
    roleNames: ['Customer'],
    entitlements: { tier: 'lifetime' },
  } as MediaAccessArgs['req']['user']

  const freeCustomer = {
    id: 'free-customer',
    roleNames: ['Customer'],
    entitlements: { tier: 'free' },
  } as MediaAccessArgs['req']['user']


  it('allows Pro and lifetime Customers to create JPEG uploads', async () => {
    expect(await canCreate(proCustomer, jpeg)).toBe(true)
    expect(await canCreate(lifetimeCustomer, jpeg)).toBe(true)
  })

  it('allows Pro Customers to create short MP4 uploads', async () => {
    expect(await canCreate(proCustomer, minimalMp4, 'video/mp4')).toBe(true)
  })

  it('denies videos longer than 60 seconds and HEIC files disguised as video', async () => {
    await expect(canCreatePost(proCustomer, videoContainer(61), 'video/mp4')).rejects.toMatchObject({
      status: 422,
    })
    expect(await canCreate(proCustomer, videoContainer(5, 'heic'), 'video/mp4')).toBe(false)
  })

  it('denies an expired Pro entitlement', async () => {
    const expired = {
      id: 'expired-customer',
      roleNames: ['Customer'],
      entitlements: { tier: 'pro', expiresAt: new Date(Date.now() - 60_000).toISOString() },
    } as MediaAccessArgs['req']['user']
    expect(await canCreate(expired, jpeg)).toBe(false)
  })

  it('denies free Customers with a valid JPEG', async () => {
    expect(await canCreate(freeCustomer, jpeg)).toBe(false)
    await expect(canCreatePost(freeCustomer, jpeg)).rejects.toMatchObject({
      status: 402,
    })
  })

  it('uses the stored entitlement over the session copy', async () => {
    const stored = (tier: 'free' | 'pro') => ({
      payload: {
        findByID: async () => ({ roleNames: ['Customer'], entitlements: { tier } }),
      } as unknown as MediaAccessArgs['req']['payload'],
    })
    expect(await canCreate(freeCustomer, jpeg, 'image/jpeg', stored('pro'))).toBe(true)
    expect(await canCreate(proCustomer, jpeg, 'image/jpeg', stored('free'))).toBe(false)
  })

  it('denies anonymous users and Customers without an allowed upload file', async () => {
    expect(await canCreate(null, jpeg)).toBe(false)
    expect(await canCreate(proCustomer)).toBe(false)
    expect(await canCreate(proCustomer, Buffer.from('<html>fake JPEG</html>'))).toBe(false)
    expect(
      await canCreate(proCustomer, Buffer.from('<html>not an image</html>'), 'text/html'),
    ).toBe(false)
  })

  it('keeps Customer update and delete access denied', async () => {
    expect(await canUpdateOrDelete('update', proCustomer)).toBe(false)
    expect(await canUpdateOrDelete('delete', proCustomer)).toBe(false)
  })

  it('preserves staff create, update and delete access without entitlements', async () => {
    const staff = { id: 'admin', roleNames: ['Admin'] } as MediaAccessArgs['req']['user']
    expect(await canCreate(staff)).toBe(true)
    expect(await canUpdateOrDelete('update', staff)).toBe(true)
    expect(await canUpdateOrDelete('delete', staff)).toBe(true)
  })
})
