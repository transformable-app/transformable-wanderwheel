import { describe, expect, it } from 'vitest'
import { Media } from '@/collections/Media'

import type { AccessArgs as MediaAccessArgs } from 'payload'

const jpeg = Buffer.from(
  '/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCAABAAEDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAb/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFQEBAQAAAAAAAAAAAAAAAAAAAAX/xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oADAMBAAIRAxEAPwCdABmX/9k=',
  'base64',
)

const canCreate = async (
  user: MediaAccessArgs['req']['user'],
  data?: Buffer,
  mimetype?: string,
) => {
  const access = Media.access?.create
  if (typeof access !== 'function') throw new Error('Media create access must be a function')

  return access({
    req: {
      user,
      file: data ? { data, mimetype: mimetype ?? 'image/jpeg' } : undefined,
    },
  } as MediaAccessArgs)
}

const canUpdateOrDelete = async (
  operation: 'update' | 'delete',
  user: MediaAccessArgs['req']['user'],
) => {
  const access = Media.access?.[operation]
  if (typeof access !== 'function') throw new Error(`Media ${operation} access must be a function`)

  return access({ req: { user } } as MediaAccessArgs)
}

describe('Media access', () => {
  it('allows a Customer to create JPEG uploads', async () => {
    expect(
      await canCreate(
        { id: 'customer', roleNames: ['Customer'] } as MediaAccessArgs['req']['user'],
        jpeg,
      ),
    ).toBe(true)
  })

  it('denies anonymous users and Customers without an allowed upload file', async () => {
    const customer = { id: 'customer', roleNames: ['Customer'] } as MediaAccessArgs['req']['user']
    expect(await canCreate(null, jpeg)).toBe(false)
    expect(await canCreate(customer)).toBe(false)
    expect(await canCreate(customer, Buffer.from('<html>fake JPEG</html>'))).toBe(false)
    expect(await canCreate(customer, Buffer.from('<html>not an image</html>'), 'text/html')).toBe(
      false,
    )
  })

  it('keeps Customer update and delete access denied', async () => {
    const customer = { id: 'customer', roleNames: ['Customer'] } as MediaAccessArgs['req']['user']
    expect(await canUpdateOrDelete('update', customer)).toBe(false)
    expect(await canUpdateOrDelete('delete', customer)).toBe(false)
  })

  it('preserves staff create, update and delete access', async () => {
    const staff = { id: 'admin', roleNames: ['Admin'] } as MediaAccessArgs['req']['user']
    expect(await canCreate(staff)).toBe(true)
    expect(await canUpdateOrDelete('update', staff)).toBe(true)
    expect(await canUpdateOrDelete('delete', staff)).toBe(true)
  })
})
