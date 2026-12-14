import React from 'react'

import { ContentDownloads, type ContentDownloadItem } from '@/components/Content/ContentDownloads'
import type { Media } from '@/payload-types'
import { cn } from '@/utilities/ui'

type DownloadsBlockProps = {
  blockType?: 'downloads'
  columns?: string | number | null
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
  }> | null
  gap?: 'sm' | 'md' | 'lg' | null
  id?: string
  width?: 'content' | 'full' | null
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

export const DownloadsBlock: React.FC<DownloadsBlockProps> = (props) => {
  const { columns, downloads, gap, id, width = 'content' } = props

  if (!downloads || downloads.length === 0) {
    return null
  }

  const downloadItems: ContentDownloadItem[] = downloads
    .map((item): ContentDownloadItem | null => {
      const isExternal = item.downloadType === 'external'
      const href = isExternal ? item.externalUrl || undefined : getMediaURL(item.mediaFile)
      const image =
        !isExternal && isImageMedia(item.mediaFile)
          ? item.mediaFile
          : typeof item.thumbnail === 'object' && item.thumbnail
            ? item.thumbnail
            : undefined

      if (!href) return null

      return {
        description: typeof item.description === 'string' ? item.description : undefined,
        file:
          !isExternal && typeof item.mediaFile === 'object' && item.mediaFile
            ? item.mediaFile
            : undefined,
        href,
        id: typeof item.id === 'string' ? item.id : undefined,
        image,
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
    return null
  }

  const columnsNum = typeof columns === 'string' ? parseInt(columns, 10) : columns || 3
  const validColumns = (columnsNum >= 1 && columnsNum <= 4 ? columnsNum : 3) as 1 | 2 | 3 | 4

  return (
    <div className={cn('my-16', width === 'content' && 'container')} id={`block-${id}`}>
      <ContentDownloads items={downloadItems} columns={validColumns} gap={gap || 'md'} />
    </div>
  )
}
