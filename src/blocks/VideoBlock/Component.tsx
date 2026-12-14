import React from 'react'
import type { DefaultTypedEditorState } from '@payloadcms/richtext-lexical'

import { BlockContentWrapper } from '@/blocks/BlockContentWrapper'
import { ContentVideo } from '@/components/Content/ContentVideo'
import RichText from '@/components/RichText'
import {
  getBlockAspectRatio,
  type BlockLayoutSettingsInput, type BlockPresentationProps,
} from '@/utilities/blockPresentation'
import type { BlockAppearanceInput } from '@/utilities/resolveBlockAppearance'

type VideoBlockProps = {
  appearance?: BlockAppearanceInput | null
  aspectRatio?: '16:9' | '4:3' | '1:1'
  autoplay?: boolean
  blockType?: 'video'
  description?: DefaultTypedEditorState
  disableInnerContainer?: boolean
  id?: string
  layoutSettings?: BlockLayoutSettingsInput | null
  title?: string
  videoFile?: string | { url?: string | null; filename?: string | null; updatedAt?: string | null }
  videoId?: string
  videoType?: 'youtube' | 'vimeo' | 'direct'
  videoUrl?: string
  width?: 'content' | 'full'
}

export const VideoBlock: React.FC<VideoBlockProps> = (props) => {
  const {
    disableInnerContainer,
    id,
    layoutSettings,
    videoType,
    videoId,
    videoUrl,
    videoFile,
    title,
    description,
    autoplay,
  } = props
  const aspectRatio = getBlockAspectRatio(props as BlockPresentationProps) as VideoBlockProps['aspectRatio']

  if (!videoType) {
    return null
  }

  if ((videoType === 'youtube' || videoType === 'vimeo') && !videoId) {
    return null
  }

  if (videoType === 'direct' && !videoUrl && !videoFile) {
    return null
  }

  return (
    <BlockContentWrapper
      disableInnerContainer={disableInnerContainer}
      id={id ?? undefined}
      layoutSettings={layoutSettings}
    >
      <ContentVideo
        videoType={videoType}
        videoId={videoId}
        videoUrl={videoUrl}
        videoFile={videoFile}
        title={title}
        description={description ? <RichText data={description} enableGutter={false} /> : undefined}
        aspectRatio={aspectRatio}
        autoplay={autoplay}
      />
    </BlockContentWrapper>
  )
}
