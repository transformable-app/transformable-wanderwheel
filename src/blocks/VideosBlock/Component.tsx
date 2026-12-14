import React from 'react'
import type { DefaultTypedEditorState } from '@payloadcms/richtext-lexical'

import { BlockContentWrapper } from '@/blocks/BlockContentWrapper'
import RichText from '@/components/RichText'
import { ContentVideo } from '@/components/Content/ContentVideo'
import { getBlockColumns, type BlockLayoutSettingsInput, type BlockPresentationProps } from '@/utilities/blockPresentation'
import type { BlockAppearanceInput } from '@/utilities/resolveBlockAppearance'
import { cn } from '@/utilities/ui'

type VideoItem = {
  id?: string
  videoType?: 'youtube' | 'vimeo' | 'direct'
  videoId?: string
  videoUrl?: string
  videoFile?: string | { url?: string | null; filename?: string | null; updatedAt?: string | null }
  title?: string
  description?: DefaultTypedEditorState
  aspectRatio?: '16:9' | '4:3' | '1:1'
  autoplay?: boolean
}

type VideosBlockProps = {
  appearance?: BlockAppearanceInput | null
  blockType?: 'videos'
  columns?: string | number
  disableInnerContainer?: boolean
  id?: string
  layoutSettings?: BlockLayoutSettingsInput | null
  videos?: VideoItem[]
  width?: 'content' | 'full'
}

const gridClassNames: Record<1 | 2 | 3, string> = {
  1: 'grid-cols-1',
  2: 'grid-cols-1 md:grid-cols-2',
  3: 'grid-cols-1 md:grid-cols-2 xl:grid-cols-3',
}

export const VideosBlock: React.FC<VideosBlockProps> = (props) => {
  const { disableInnerContainer, id, videos, layoutSettings } = props

  const validVideos = (videos || []).filter((video) => {
    if (!video.videoType) return false
    if ((video.videoType === 'youtube' || video.videoType === 'vimeo') && !video.videoId) return false
    if (video.videoType === 'direct' && !video.videoUrl && !video.videoFile) return false
    return true
  })

  if (validVideos.length === 0) {
    return null
  }

  const parsedColumns = parseInt(getBlockColumns(props as BlockPresentationProps, '2'), 10)
  const validColumns = (parsedColumns >= 1 && parsedColumns <= 3 ? parsedColumns : 2) as 1 | 2 | 3

  return (
    <BlockContentWrapper
      disableInnerContainer={disableInnerContainer}
      id={id}
      layoutSettings={layoutSettings}
    >
      <div className={cn('grid gap-8', gridClassNames[validColumns])}>
        {validVideos.map((video, index) => (
          <ContentVideo
            key={video.id || `${video.videoType}-${video.videoId || video.videoUrl || index}`}
            videoType={video.videoType as NonNullable<VideoItem['videoType']>}
            videoId={video.videoId}
            videoUrl={video.videoUrl}
            videoFile={video.videoFile}
            title={video.title}
            description={
              video.description ? <RichText data={video.description} enableGutter={false} /> : undefined
            }
            aspectRatio={video.aspectRatio}
            autoplay={video.autoplay}
          />
        ))}
      </div>
    </BlockContentWrapper>
  )
}
