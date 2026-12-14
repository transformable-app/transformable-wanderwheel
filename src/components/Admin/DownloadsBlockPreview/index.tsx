'use client'

import { Banner } from '@payloadcms/ui/elements/Banner'
import React from 'react'

import { ContentDownloads, type ContentDownloadItem } from '@/components/Content/ContentDownloads'
import type { Media } from '@/payload-types'

type DownloadsBlockPreviewProps = {
  columns?: string | number
  downloads?: Array<{
    id?: string | null
    description?: string | null
    downloadType?: 'media' | 'external' | null
    externalUrl?: string | null
    linkLabel?: string | null
    mediaFile?: string | number | Media | null
    openInNewTab?: boolean | null
    thumbnail?: string | number | Media | null
    title?: string | null
  }>
  gap?: 'sm' | 'md' | 'lg'
  width?: 'content' | 'full'
}

const getMediaURL = (media?: string | number | Media | null) => {
  if (!media || typeof media !== 'object') return undefined

  return typeof media.url === 'string' && media.url.length > 0 ? media.url : undefined
}

const isImageMedia = (media?: string | number | Media | null): media is Media => {
  return Boolean(
    media &&
      typeof media === 'object' &&
      typeof media.mimeType === 'string' &&
      media.mimeType.startsWith('image/'),
  )
}

export const DownloadsBlockPreview: React.FC<DownloadsBlockPreviewProps> = ({
  columns: columnsProp = '3',
  downloads = [],
  gap = 'md',
  width = 'content',
}) => {
  const columnsNum = typeof columnsProp === 'string' ? parseInt(columnsProp, 10) : columnsProp
  const columns = (columnsNum >= 1 && columnsNum <= 4 ? columnsNum : 3) as 1 | 2 | 3 | 4

  if (!downloads || downloads.length === 0) {
    return (
      <Banner type="info">
        <p>No downloads configured. Add downloads to see the preview.</p>
      </Banner>
    )
  }

  const downloadItems: ContentDownloadItem[] = downloads
    .map((item): ContentDownloadItem | null => {
      const isExternal = item.downloadType === 'external'
      const href = isExternal ? item.externalUrl || undefined : getMediaURL(item.mediaFile)

      if (!href) return null

      return {
        description: typeof item.description === 'string' ? item.description : undefined,
        file:
          !isExternal && typeof item.mediaFile === 'object' && item.mediaFile
            ? item.mediaFile
            : undefined,
        href,
        id: typeof item.id === 'string' ? item.id : undefined,
        image:
          !isExternal && isImageMedia(item.mediaFile)
            ? item.mediaFile
            : typeof item.thumbnail === 'object' && item.thumbnail
              ? item.thumbnail
              : undefined,
        label:
          typeof item.linkLabel === 'string' && item.linkLabel.trim().length > 0
            ? item.linkLabel
            : isExternal
              ? 'Open Link'
              : 'Download',
        openInNewTab: item.openInNewTab !== false,
        title: typeof item.title === 'string' ? item.title : undefined,
        type: isExternal ? 'external' : 'media',
      }
    })
    .filter((item): item is ContentDownloadItem => Boolean(item))

  if (downloadItems.length === 0) {
    return (
      <Banner type="info">
        <p>No valid downloads configured. Add media files or external URLs to see the preview.</p>
      </Banner>
    )
  }

  return (
    <div className="p-4">
      <Banner type="success" className="mb-4">
        <p>
          Downloads Preview ({downloadItems.length} items, {columns} columns) - Width:{' '}
          {width === 'content' ? 'Content' : 'Full'}
        </p>
      </Banner>
      <div className={width === 'content' ? 'mx-auto max-w-[1200px]' : 'w-full'}>
        <ContentDownloads items={downloadItems} columns={columns} gap={gap} />
      </div>
    </div>
  )
}

export default DownloadsBlockPreview
