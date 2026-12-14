import React from 'react'

import { BlockContentWrapper } from '@/blocks/BlockContentWrapper'
import { ContentCarousel, type ContentCarouselItem } from '@/components/Content/ContentCarousel'
import type { BlockLayoutSettingsInput } from '@/utilities/blockPresentation'
import type { BlockAppearanceInput } from '@/utilities/resolveBlockAppearance'

type CarouselBlockProps = {
  appearance?: BlockAppearanceInput | null
  autoPlay?: boolean
  autoplayDelay?: number
  blockType?: 'carousel'
  disableInnerContainer?: boolean
  id?: string
  items?: Array<{
    id?: string
    title?: string
    description?: string
    content?: string
    image?: string | { url?: string }
  }>
  layoutSettings?: BlockLayoutSettingsInput | null
  showNavigation?: boolean
  width?: 'content' | 'full'
}

export const CarouselBlock: React.FC<CarouselBlockProps> = (props) => {
  const { disableInnerContainer, id, items, showNavigation, autoPlay, autoplayDelay, layoutSettings } =
    props

  if (!items || items.length === 0) {
    return null
  }

  const carouselItems: ContentCarouselItem[] = items.map((item) => ({
    id: typeof item.id === 'string' ? item.id : undefined,
    title: typeof item.title === 'string' ? item.title : undefined,
    description: typeof item.description === 'string' ? item.description : undefined,
    content: typeof item.content === 'string' ? item.content : undefined,
    image:
      typeof item.image === 'object' && item.image && 'url' in item.image
        ? (item.image.url as string)
        : undefined,
  }))

  return (
    <BlockContentWrapper
      disableInnerContainer={disableInnerContainer}
      id={id ?? undefined}
      layoutSettings={layoutSettings}
    >
      <ContentCarousel
        items={carouselItems}
        showNavigation={showNavigation}
        autoPlay={autoPlay}
        autoplayDelay={autoplayDelay}
      />
    </BlockContentWrapper>
  )
}
