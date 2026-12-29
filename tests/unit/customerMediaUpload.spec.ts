// @vitest-environment node
import { NextRequest } from 'next/server'
import type { PayloadRequest } from 'payload'
import sharp from 'sharp'
import { describe, expect, it, vi } from 'vitest'
import config from '@payload-config'
import { hasFfmpeg, realVideo, videoContainer } from '../helpers/mediaFixtures'

const customer = { id: 'customer', collection: 'users', roleNames: ['Customer'] }

async function send(
  request: { body: BodyInit; headers?: Record<string, string> },
  { user = customer as object | null, tier = 'pro' } = {},
) {
  const resolved = await config
  const media = resolved.collections.find((c) => c.slug === 'media')!
  const endpoint = (media.endpoints || []).find((e) => e.method === 'post' && e.path === '/')!
  const create = vi.fn(async ({ data, file, req }) => {
    req.file = file
    expect(await media.access.create!({ req })).toBe(true)
    let doc = { ...data, filename: file.name, mimeType: file.mimetype }
    for (const hook of media.hooks.beforeChange)
      doc = (await hook({ data: doc, operation: 'create', req } as never)) || doc
    return doc
  })
  const req = Object.assign(
    new NextRequest('https://example.org/api/media', {
      method: 'POST',
      ...request,
      duplex: 'half',
    } as never),
    {
      payload: {
        config: resolved,
        collections: { media: { config: media } },
        findByID: async () => ({ roleNames: ['Customer'], entitlements: { tier } }),
        create,
      },
      user,
      context: {},
      query: {},
      routeParams: { collection: 'media' },
    },
  ) as unknown as PayloadRequest
  return { response: Promise.resolve(endpoint.handler(req)), create, req }
}

function form(data: Buffer, type: string, name: string) {
  const body = new FormData()
  body.append('file', new Blob([new Uint8Array(data)], { type }), name)
  return { body }
}

const jpeg = () =>
  sharp({ create: { width: 8, height: 8, channels: 3, background: 'red' } })
    .jpeg()
    .toBuffer()

describe('customer media upload endpoint', () => {
  it('rejects anonymous and free uploads before reading the body', async () => {
    const anonymous = await send(form(await jpeg(), 'image/jpeg', 'a.jpg'), { user: null })
    await expect(anonymous.response).rejects.toMatchObject({ status: 401 })
    const free = await send(form(await jpeg(), 'image/jpeg', 'a.jpg'), { tier: 'free' })
    await expect(free.response).rejects.toMatchObject({ status: 402 })
    expect(free.req.bodyUsed).toBe(false)
  })

  it('stops reading an oversized upload without a declared length', async () => {
    const chunk = new Uint8Array(1024 * 1024)
    let sent = 0
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(
          new TextEncoder().encode(
            '--x\r\nContent-Disposition: form-data; name="file"; filename="a.mp4"\r\nContent-Type: video/mp4\r\n\r\n',
          ),
        )
      },
      pull(controller) {
        sent++
        controller.enqueue(chunk)
      },
    })
    const { response } = await send({
      body,
      headers: { 'content-type': 'multipart/form-data; boundary=x' },
    })
    await expect(response).rejects.toMatchObject({ status: 413 })
    expect(sent).toBeLessThan(110)
  })

  it('stores the detected type when the client mislabels a photo', async () => {
    const { response } = await send(form(await jpeg(), 'video/mp4', 'clip.mp4'))
    const result = await response
    expect(result.status).toBe(201)
    expect((await result.json()).doc).toMatchObject({
      filename: 'clip.jpg',
      mimeType: 'image/jpeg',
      mediaKind: 'image',
      uploadedBy: 'customer',
    })
  })

  it('passes staff uploads to the built-in Payload handler', async () => {
    const media = (await config).collections.find((c) => c.slug === 'media')!
    const [, builtin] = (media.endpoints || []).filter((e) => e.method === 'post' && e.path === '/')
    const spy = vi.spyOn(builtin, 'handler').mockResolvedValue(new Response('builtin'))
    const { response } = await send(form(await jpeg(), 'image/jpeg', 'a.jpg'), {
      user: { id: 'admin', collection: 'users', roleNames: ['Admin'] },
    })
    expect(await (await response).text()).toBe('builtin')
    spy.mockRestore()
  })

  it.skipIf(!hasFfmpeg)(
    'accepts an HEVC recording and leaves conversion to the background job',
    async () => {
      const { response } = await send(form(realVideo(), 'video/quicktime', 'IMG_0001.MOV'))
      const { doc } = await (await response).json()
      expect(doc).toMatchObject({
        filename: 'IMG_0001.mov',
        mimeType: 'video/quicktime',
        mediaKind: 'video',
        processingStatus: 'pending',
        width: 320,
        height: 240,
      })
      expect(doc.durationSeconds).toBeGreaterThan(0)
      expect(doc.processingRetryAt).toBeTruthy()

      const broken = await send(form(videoContainer(5), 'video/mp4', 'broken.mp4'))
      await expect(broken.response).rejects.toMatchObject({ status: 422 })
    },
    30_000,
  )
})
