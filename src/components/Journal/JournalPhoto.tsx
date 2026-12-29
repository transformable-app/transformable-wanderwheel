'use client'

import { useEffect, useState } from 'react'
import type { Media } from '@/payload-types'

type Props = { mediaId: string; alt: string; full?: boolean }

export function JournalPhoto(props: Props) {
  return <Photo key={props.mediaId} {...props} />
}

function Photo({ mediaId, alt, full }: Props) {
  const [media, setMedia] = useState<Media | null>()
  const [failedSize, setFailedSize] = useState<string>()

  useEffect(() => {
    const controller = new AbortController()
    async function load() {
      const response = await fetch('/api/media/' + encodeURIComponent(mediaId) + '?depth=0', {
        signal: controller.signal,
      })
      if (!response.ok) throw new Error('Photo unavailable')
      const doc: Media = await response.json()
      if (!controller.signal.aborted) setMedia(doc)
    }
    void load().catch(() => {
      if (!controller.signal.aborted) setMedia(null)
    })
    return () => controller.abort()
  }, [mediaId])

  const resized = full
    ? media?.sizes?.xlarge?.url || media?.sizes?.large?.url
    : media?.sizes?.thumbnail?.url
  const src = resized && resized !== failedSize ? resized : media?.url
  if (!src)
    return (
      <span className="trip-photo-loading" role="status">
        {media === undefined ? 'Loading photo…' : 'Photo unavailable'}
      </span>
    )
  return (
    <img
      className={full ? 'trip-photo-viewer-image' : undefined}
      src={src}
      alt={media?.alt || alt}
      loading={full ? 'eager' : 'lazy'}
      onError={() => (src === media?.url ? setMedia(null) : setFailedSize(src))}
    />
  )
}
