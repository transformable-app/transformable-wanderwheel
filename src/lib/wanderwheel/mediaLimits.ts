export const CUSTOMER_MAX_PHOTO_BYTES = 15 * 1024 * 1024
export const CUSTOMER_MAX_VIDEO_BYTES = 100 * 1024 * 1024
export const CUSTOMER_MAX_VIDEO_SECONDS = 60
// Containers often report a 60-second clip as a few frames longer.
const VIDEO_DURATION_GRACE_SECONDS = 0.5

export const PHOTO_SIZE_MESSAGE = 'Photos must be 15MB or smaller.'
export const VIDEO_SIZE_MESSAGE = 'Videos must be 100MB or smaller.'
export const VIDEO_DURATION_MESSAGE = 'Videos must be 60 seconds or shorter.'
export const MEDIA_UPGRADE_MESSAGE =
  'Wanderwheel Pro is required to upload photos and videos to your trips.'

export function isVideoUpload(mimeType?: string | null, name?: string | null) {
  if (mimeType?.startsWith('video/')) return true
  if (mimeType?.startsWith('image/')) return false
  return Boolean(name && /\.(mp4|mov|m4v)$/i.test(name))
}

export function isVideoTooLong(seconds: number) {
  return seconds >= CUSTOMER_MAX_VIDEO_SECONDS + VIDEO_DURATION_GRACE_SECONDS
}

export function customerUploadError(file: {
  size?: number | null
  mimeType?: string | null
  name?: string | null
  durationSeconds?: number | null
}) {
  const video = isVideoUpload(file.mimeType, file.name)
  if (video && file.durationSeconds && isVideoTooLong(file.durationSeconds))
    return VIDEO_DURATION_MESSAGE
  if (!file.size) return null
  if (video) return file.size > CUSTOMER_MAX_VIDEO_BYTES ? VIDEO_SIZE_MESSAGE : null
  return file.size > CUSTOMER_MAX_PHOTO_BYTES ? PHOTO_SIZE_MESSAGE : null
}

export function formatMediaDuration(seconds: number) {
  const total = Math.max(0, Math.round(seconds))
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`
}

export function isMediaProcessing(status?: string | null) {
  return status === 'pending' || status === 'processing'
}

export const MEDIA_POLL_MS = 3000
