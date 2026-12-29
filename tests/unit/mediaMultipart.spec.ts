// @vitest-environment node
import { expect, it } from 'vitest'
import { addDataAndFileToRequest, type PayloadRequest } from 'payload'
import sharp from 'sharp'
import config from '@payload-config'

it('accepts a customer photo through the configured Payload multipart handler', async () => {
  const resolved = await config
  const media = resolved.collections.find((c) => c.slug === 'media')!
  const data = await sharp({ create: { width: 4, height: 4, channels: 3, background: 'red' } })
    .jpeg()
    .toBuffer()
  const body = new FormData()
  body.append('file', new Blob([new Uint8Array(data)], { type: 'image/jpeg' }), 'photo.jpg')
  const req = Object.assign(
    new Request('https://example.org/api/media', { method: 'POST', body }),
    {
      payload: { config: resolved },
      user: { id: 'customer', collection: 'users', roleNames: ['Customer'] },
    },
  ) as unknown as PayloadRequest
  await addDataAndFileToRequest(req)
  expect(req.file?.data).toEqual(data)
  expect(await media.access.create!({ req })).toBe(true)
})

it.each([
  [false, undefined, 401],
  [true, undefined, 400],
  [true, Buffer.from('invalid image'), 422],
  [true, Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="4" height="4"/>'), 415],
] as const)(
  'distinguishes upload errors for signed-in=%s, file=%s, status=%i',
  async (signedIn, data, status) => {
    const media = (await config).collections.find((c) => c.slug === 'media')!
    const req = {
      method: 'POST',
      routeParams: { collection: 'media' },
      user: signedIn ? { collection: 'users', roleNames: ['Customer'] } : null,
      file: data ? { data, mimetype: 'image/jpeg' } : undefined,
    } as unknown as PayloadRequest
    await expect(media.access.create!({ req })).rejects.toMatchObject({ status, isPublic: true })
  },
)
