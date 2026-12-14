'use client'

import { Banner } from '@payloadcms/ui/elements/Banner'
import React from 'react'

type VideoItem = {
  videoType?: 'youtube' | 'vimeo' | 'direct'
  videoId?: string
  videoUrl?: string
  videoFile?: string | { url?: string | null; filename?: string | null }
  title?: string
}

export type VideosBlockPreviewProps = {
  videos?: VideoItem[]
  columns?: string | number
  width?: 'content' | 'full'
}

export const VideosBlockPreview: React.FC<VideosBlockPreviewProps> = ({
  videos,
  columns = '2',
  width = 'content',
}) => {
  const validVideos = (videos || []).filter((video) => {
    if (!video.videoType) return false
    if ((video.videoType === 'youtube' || video.videoType === 'vimeo') && !video.videoId) return false
    if (video.videoType === 'direct' && !video.videoUrl && !video.videoFile) return false
    return true
  })

  if (validVideos.length === 0) {
    return (
      <Banner type="info">
        <p>Add at least one valid video to preview this block.</p>
      </Banner>
    )
  }

  return (
    <div className="p-4">
      <Banner type="success">
        <p>
          Video Grid Preview ({validVideos.length} videos, {columns} column
          {String(columns) === '1' ? '' : 's'}) - Width: {width === 'content' ? 'Content' : 'Full'}
        </p>
      </Banner>
    </div>
  )
}

export default VideosBlockPreview
