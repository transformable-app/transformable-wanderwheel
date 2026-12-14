import React from 'react'
import type { DefaultTypedEditorState } from '@payloadcms/richtext-lexical'

import { BlockContentWrapper } from '@/blocks/BlockContentWrapper'
import { ContentTimeline, type ContentTimelineItem } from '@/components/Content/ContentTimeline'
import RichText from '@/components/RichText'
import type { BlockLayoutSettingsInput } from '@/utilities/blockPresentation'
import type { BlockAppearanceInput } from '@/utilities/resolveBlockAppearance'

type TimelineBlockProps = {
  appearance?: BlockAppearanceInput | null
  blockType?: 'timeline'
  disableInnerContainer?: boolean
  id?: string
  items?: Array<{
    id?: string
    date?: string
    title?: string
    description?: DefaultTypedEditorState
    icon?: string
  }>
  layoutSettings?: BlockLayoutSettingsInput | null
  orientation?: 'vertical' | 'horizontal'
  width?: 'content' | 'full'
}

export const TimelineBlock: React.FC<TimelineBlockProps> = (props) => {
  const { disableInnerContainer, id, items, orientation, layoutSettings } = props

  if (!items || items.length === 0) {
    return null
  }

  const timelineItems: ContentTimelineItem[] = items
    .filter((item) => item.date && item.title)
    .map((item) => ({
      id: typeof item.id === 'string' ? item.id : undefined,
      date: typeof item.date === 'string' ? item.date : '',
      title: typeof item.title === 'string' ? item.title : '',
      description: item.description ? <RichText data={item.description} enableGutter={false} /> : undefined,
      icon: typeof item.icon === 'string' ? item.icon : undefined,
    }))

  if (timelineItems.length === 0) {
    return null
  }

  return (
    <BlockContentWrapper
      disableInnerContainer={disableInnerContainer}
      id={id ?? undefined}
      layoutSettings={layoutSettings}
    >
      <ContentTimeline items={timelineItems} orientation={orientation} />
    </BlockContentWrapper>
  )
}
