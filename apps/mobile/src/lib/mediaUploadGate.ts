import { Alert } from 'react-native'
import { MobileError, type MobileSession } from '@web/lib/wanderwheel/client'
import { customerUploadError } from '@web/lib/wanderwheel/mediaLimits'
import { canUploadJournalMedia } from '@web/lib/wanderwheel/pricing'

export const MEDIA_ENTRY_LIMIT_MESSAGE = 'An entry can have up to 20 media files.'

export function isMediaUploadPaywalled(session: MobileSession | null, isDemo: boolean) {
  return !isDemo && !canUploadJournalMedia(session)
}

export function mediaAssetError(asset: {
  fileSize?: number | null
  mimeType?: string | null
  fileName?: string | null
  type?: string | null
  duration?: number | null
}) {
  const video = asset.type === 'video'
  return customerUploadError({
    size: asset.fileSize,
    mimeType: video ? 'video/mp4' : asset.mimeType || 'image/jpeg',
    name: asset.fileName,
    durationSeconds: video && asset.duration ? asset.duration / 1000 : null,
  })
}

export function isMediaSubscriptionError(err: unknown) {
  return err instanceof MobileError && err.status === 402
}

export function showProMediaUpgradeAlert(pushPaywall: () => void) {
  Alert.alert(
    'Bring your journey to life',
    'Add photos and videos to your stops and rides with Wanderwheel Pro.',
    [
      { text: 'Maybe later', style: 'cancel' },
      { text: 'Upgrade to Pro', onPress: pushPaywall },
    ],
  )
}
