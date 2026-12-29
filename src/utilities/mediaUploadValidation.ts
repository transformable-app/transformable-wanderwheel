import sharp from 'sharp'

import {
  CUSTOMER_MAX_PHOTO_BYTES,
  CUSTOMER_MAX_VIDEO_BYTES,
  isVideoTooLong,
  PHOTO_SIZE_MESSAGE,
  VIDEO_DURATION_MESSAGE,
  VIDEO_SIZE_MESSAGE,
} from '@/lib/wanderwheel/mediaLimits'

const MAX_BOXES = 10_000
const UNREADABLE_VIDEO = 'The server could not read this video. Try an MP4 or MOV.'

const IMAGE_TYPES: Record<string, { mime: string; ext: string }> = {
  jpeg: { mime: 'image/jpeg', ext: 'jpg' },
  png: { mime: 'image/png', ext: 'png' },
  webp: { mime: 'image/webp', ext: 'webp' },
  gif: { mime: 'image/gif', ext: 'gif' },
  avif: { mime: 'image/avif', ext: 'avif' },
  heic: { mime: 'image/heic', ext: 'heic' },
}

// ISO base media files that are photos, camera RAW files, or audio.
const NON_VIDEO_BRANDS = new Set([
  'avci',
  'avif',
  'avis',
  'crx ',
  'heic',
  'heim',
  'heis',
  'heix',
  'hevc',
  'hevm',
  'hevs',
  'hevx',
  'M4A ',
  'M4B ',
  'M4P ',
  'mif1',
  'msf1',
])
const LEGACY_QUICKTIME_BOXES = new Set(['free', 'mdat', 'moov', 'skip', 'wide'])

type Box = { type: string; start: number; end: number }

function readBoxes(data: Buffer, start: number, end: number): Box[] | null {
  const boxes: Box[] = []
  let offset = start
  while (offset < end) {
    if (boxes.length >= MAX_BOXES || end - offset < 8) return null
    const size32 = data.readUInt32BE(offset)
    const type = data.toString('latin1', offset + 4, offset + 8)
    let header = 8
    let size = size32
    if (size32 === 1) {
      if (end - offset < 16) return null
      const size64 = data.readBigUInt64BE(offset + 8)
      if (size64 > BigInt(Number.MAX_SAFE_INTEGER)) return null
      size = Number(size64)
      header = 16
    } else if (size32 === 0) {
      size = end - offset
    }
    if (size < header || offset + size > end) return null
    boxes.push({ type, start: offset + header, end: offset + size })
    offset += size
  }
  return boxes
}

function children(data: Buffer, box: Box | undefined, type: string) {
  if (!box) return []
  return (readBoxes(data, box.start, box.end) ?? []).filter((child) => child.type === type)
}

export function ftypBrands(data: Buffer): string[] | null {
  if (data.length < 16 || data.toString('latin1', 4, 8) !== 'ftyp') return null
  const boxSize = data.readUInt32BE(0)
  if (boxSize < 16 || boxSize > data.length) return null
  const brands = [data.toString('latin1', 8, 12)]
  for (let offset = 16; offset + 4 <= Math.min(boxSize, 1024); offset += 4)
    brands.push(data.toString('latin1', offset, offset + 4))
  return brands
}

function isVideoContainer(data: Buffer) {
  if (data.length < 16) return false
  const first = data.toString('latin1', 4, 8)
  if (LEGACY_QUICKTIME_BOXES.has(first)) return true
  const brands = ftypBrands(data)
  return Boolean(brands && !brands.some((brand) => NON_VIDEO_BRANDS.has(brand)))
}

function trackSeconds(data: Buffer, box: Box | undefined): number | null {
  // mvhd and mdhd share the same layout for timescale and duration.
  if (!box) return null
  const version = data[box.start]
  const length = box.end - box.start
  let timescale: number
  let duration: number
  if (version === 0 && length >= 20) {
    timescale = data.readUInt32BE(box.start + 12)
    duration = data.readUInt32BE(box.start + 16)
    if (duration === 0xffffffff) return null
  } else if (version === 1 && length >= 32) {
    timescale = data.readUInt32BE(box.start + 20)
    duration = Number(data.readBigUInt64BE(box.start + 24))
  } else return null
  return timescale > 0 && duration > 0 ? duration / timescale : null
}

/** Reads the movie header. Returns null when the file has no video track. */
export function inspectVideoContainer(data: Buffer): { seconds: number | null } | null {
  if (!isVideoContainer(data)) return null
  const moov = readBoxes(data, 0, data.length)?.find((box) => box.type === 'moov')
  if (!moov) return null
  let hasVideo = false
  let seconds = trackSeconds(data, children(data, moov, 'mvhd')[0])
  for (const trak of children(data, moov, 'trak')) {
    const mdia = children(data, trak, 'mdia')[0]
    const hdlr = children(data, mdia, 'hdlr')[0]
    if (!hdlr || hdlr.end - hdlr.start < 12) continue
    if (data.toString('latin1', hdlr.start + 8, hdlr.start + 12) !== 'vide') continue
    hasVideo = true
    const track = trackSeconds(data, children(data, mdia, 'mdhd')[0])
    if (track !== null && (seconds === null || track > seconds)) seconds = track
  }
  return hasVideo ? { seconds } : null
}

async function inspectImage(data: Buffer) {
  try {
    const { format, compression } = await sharp(data).metadata()
    if (format === 'heif') return IMAGE_TYPES[compression === 'av1' ? 'avif' : 'heic']
    return format && Object.hasOwn(IMAGE_TYPES, format) ? IMAGE_TYPES[format] : 'unsupported'
  } catch {
    return null
  }
}

export type CustomerUploadKind = 'image' | 'video'

export type CustomerUploadCheck =
  | { ok: true; kind: CustomerUploadKind; mime: string; ext: string; seconds?: number | null }
  | { ok: false; status: number; message: string }

const reject = (status: number, message: string): CustomerUploadCheck => ({
  ok: false,
  status,
  message,
})

/** Validates customer uploads from their bytes, ignoring the client's MIME type and filename. */
export async function checkCustomerUpload(data: Buffer): Promise<CustomerUploadCheck> {
  if (data.length > CUSTOMER_MAX_VIDEO_BYTES) return reject(413, VIDEO_SIZE_MESSAGE)

  if (isVideoContainer(data)) {
    const video = inspectVideoContainer(data)
    if (video) {
      if (video.seconds !== null && isVideoTooLong(video.seconds))
        return reject(422, VIDEO_DURATION_MESSAGE)
      const brand = ftypBrands(data)?.[0]
      return {
        ok: true,
        kind: 'video',
        ...(!brand || brand === 'qt  '
          ? { mime: 'video/quicktime', ext: 'mov' }
          : { mime: 'video/mp4', ext: 'mp4' }),
        seconds: video.seconds,
      }
    }
    if (ftypBrands(data)) return reject(422, UNREADABLE_VIDEO)
  }

  const image = await inspectImage(data)
  if (!image)
    return reject(422, 'The server could not read this file. Try a JPEG, PNG, MP4, or MOV.')
  if (image === 'unsupported')
    return reject(415, 'Unsupported media format. Try a JPEG, PNG, MP4, or MOV.')
  if (data.length > CUSTOMER_MAX_PHOTO_BYTES) return reject(413, PHOTO_SIZE_MESSAGE)
  return { ok: true, kind: 'image', ...image }
}
