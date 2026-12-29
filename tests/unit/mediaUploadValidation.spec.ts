// @vitest-environment node
import sharp from 'sharp'
import { describe, expect, it } from 'vitest'

import { customerUploadError } from '@/lib/wanderwheel/mediaLimits'
import { canUploadJournalMedia, ownsWanderwheelPro } from '@/lib/wanderwheel/pricing'
import { processCustomerVideo } from '@/utilities/customerVideo'
import { checkCustomerUpload } from '@/utilities/mediaUploadValidation'
import { hasFfmpeg, realVideo, videoContainer } from '../helpers/mediaFixtures'

const MB = 1024 * 1024

describe('customer media validation', () => {
  it.each(['isom', 'mp42', 'qt  '])('accepts a short %s video', async (brand) => {
    expect(await checkCustomerUpload(videoContainer(12, brand))).toMatchObject({
      ok: true,
      kind: 'video',
      seconds: 12,
    })
  })

  it('rejects long videos, audio-only files, and broken containers', async () => {
    expect(await checkCustomerUpload(videoContainer(61))).toMatchObject({ ok: false, status: 422 })
    expect(await checkCustomerUpload(videoContainer(5, 'isom', 'soun'))).toMatchObject({
      ok: false,
    })
    expect(await checkCustomerUpload(videoContainer(5).subarray(0, 40))).toMatchObject({
      ok: false,
    })
    expect(await checkCustomerUpload(videoContainer(5, 'heic'))).toMatchObject({ ok: false })
  })

  it('treats AVIF as a photo and applies the photo size limit', async () => {
    const avif = await sharp({
      create: { width: 16, height: 16, channels: 3, background: 'red' },
    })
      .avif()
      .toBuffer()
    expect(await checkCustomerUpload(avif)).toMatchObject({
      ok: true,
      kind: 'image',
      mime: 'image/avif',
    })
    expect(await checkCustomerUpload(Buffer.concat([avif, Buffer.alloc(16 * MB)]))).toMatchObject({
      ok: false,
      status: 413,
    })
  })

  it('shares upload rules with the clients', () => {
    expect(canUploadJournalMedia({ roleNames: ['Admin'] })).toBe(true)
    expect(canUploadJournalMedia({ roleNames: ['Customer'] })).toBe(true)
    expect(
      canUploadJournalMedia({
        roleNames: ['Customer', 'Wanderwheel Follower'],
        entitlements: { tier: 'free' },
      }),
    ).toBe(false)
    const expired = {
      isPro: true,
      roleNames: ['Customer'],
      entitlements: { tier: 'pro' as const, expiresAt: '2020-01-01T00:00:00Z' },
    }
    expect(canUploadJournalMedia(expired)).toBe(false)
    expect(ownsWanderwheelPro(expired)).toBe(false)
    expect(ownsWanderwheelPro({ isPro: true, roleNames: ['Customer'] })).toBe(true)
    expect(
      customerUploadError({ size: MB, mimeType: 'video/quicktime', durationSeconds: 75 }),
    ).toMatch(/60 seconds/)
    expect(customerUploadError({ size: 20 * MB, mimeType: 'image/heic' })).toMatch(/15MB/)
    expect(customerUploadError({ size: 20 * MB, name: 'clip.MOV' })).toBeNull()
  })
})

describe.skipIf(!hasFfmpeg)('customer video conversion', () => {
  it.each(['libx265', 'libx264'] as const)(
    'converts %s MOV into an H.264 MP4 with a poster',
    async (codec) => {
      const input = realVideo(codec)
      expect(await checkCustomerUpload(input)).toMatchObject({ ok: true, kind: 'video' })
      const output = await processCustomerVideo(input)
      expect(output).toMatchObject({ width: 320, height: 240 })
      expect(output.seconds).toBeCloseTo(1, 0)
      expect(output.data.includes('avc1')).toBe(true)
      expect(output.data.includes('mp4a')).toBe(true)
      expect(output.data.includes('+41.8781')).toBe(false)
      expect((await sharp(output.poster.data).metadata()).format).toBe('jpeg')
    },
    30_000,
  )

  it('rejects a container without decodable video', async () => {
    await expect(processCustomerVideo(videoContainer(5))).rejects.toMatchObject({ status: 422 })
  })
})
