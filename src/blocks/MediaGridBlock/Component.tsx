import React from 'react'

import type { MediaGridBlock as MediaGridBlockProps } from '@/payload-types'
import { cn } from '@/utilities/ui'

import { MediaGridBlockClient, type MediaGridItem } from './Component.client'

export const MediaGridBlock: React.FC<MediaGridBlockProps> = (props) => {
  const { id, items, gap, aspectRatio, width = 'content' } = props

  const resolvedItems: MediaGridItem[] = (items || [])
    .filter((item) => typeof item.media === 'object' && item.media?.url)
    .map((item) => ({
      id: item.id,
      media: item.media as MediaGridItem['media'],
      columns: item.columns,
      caption: item.caption,
      behavior: item.behavior,
      link: item.link,
    }))

  if (resolvedItems.length === 0) {
    return null
  }

  return (
    <div className={cn(width === 'content' && 'container')} id={id ? `block-${id}` : undefined}>
      <MediaGridBlockClient items={resolvedItems} gap={gap} aspectRatio={aspectRatio} />
    </div>
  )
}
