'use client'

import { useEffect, useState } from 'react'
import { Play } from 'lucide-react'
import { formatMediaDuration, isMediaProcessing, MEDIA_POLL_MS } from '@/lib/wanderwheel/mediaLimits'
import type { Media } from '@/payload-types'

type Props = { mediaId: string; alt: string; full?: boolean }

export function JournalPhoto(props: Props) {
  return <Photo key={props.mediaId} {...props} />
}

function Photo({ mediaId, alt, full }: Props) {
  const [media, setMedia] = useState<Media | null>()
  const [failedSize, setFailedSize] = useState<string>()
  const [videoFailed, setVideoFailed] = useState(false)

  useEffect(() => {
    const controller = new AbortController()
    let timer: ReturnType<typeof setTimeout> | undefined
    async function load(polling = false) {
      const poll = () => {
        timer = setTimeout(() => void load(true), MEDIA_POLL_MS)
      }
      try {
        const response = await fetch('/api/media/' + encodeURIComponent(mediaId) + '?depth=0', {
          signal: controller.signal,
          cache: polling ? 'no-store' : 'default',
        })
        if (!response.ok) {
          if (polling && response.status >= 500) throw new Error('Retry')
          if (!controller.signal.aborted) setMedia(null)
          return
        }
        const doc: Media = await response.json()
        if (controller.signal.aborted) return
        setMedia(doc)
        if (isMediaProcessing(doc.processingStatus)) poll()
      } catch {
        if (controller.signal.aborted) return
        if (polling) poll()
        else setMedia(null)
      }
    }
    void load()
    return () => {
      controller.abort()
      clearTimeout(timer)
    }
  }, [mediaId])

  if (isMediaProcessing(media?.processingStatus))
    return (
      <span className="trip-photo-loading" role="status">
        Processing video…
      </span>
    )
  if (media?.processingStatus === 'failed')
    return (
      <span className="trip-photo-loading" role="status">
        {full ? media.processingError || 'Video processing failed' : 'Video failed'}
      </span>
    )

  if (media?.url && (media.mediaKind === 'video' || media.mimeType?.startsWith('video/'))) {
    const poster = media.sizes?.thumbnail?.url || undefined
    const label = media.alt || alt
    if (full)
      return videoFailed ? (
        <span className="trip-photo-loading" role="status">
          Video unavailable
        </span>
      ) : (
        <video
          className="trip-photo-viewer-image"
          src={media.url}
          poster={poster}
          controls
          playsInline
          preload="metadata"
          aria-label={label}
          onError={() => setVideoFailed(true)}
        />
      )
    return (
      <span className="journal-video-thumb">
        {poster ? (
          <img src={poster} alt={label} loading="lazy" />
        ) : (
          // The fragment makes Safari paint a first frame.
          <video src={media.url + '#t=0.1'} muted playsInline preload="metadata" aria-hidden tabIndex={-1} />
        )}
        <span className="journal-video-badge">
          <Play size={14} aria-hidden fill="currentColor" />
          {typeof media.durationSeconds === 'number' && formatMediaDuration(media.durationSeconds)}
        </span>
      </span>
    )
  }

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
