import React from 'react'

import { BlockContentWrapper } from '@/blocks/BlockContentWrapper'
import { ContentGallery, type ContentGalleryItem } from '@/components/Content/ContentGallery'
import {
  getBlockAspectRatio,
  getBlockColumns,
  getBlockGap,
  type BlockLayoutSettingsInput, type BlockPresentationProps,
} from '@/utilities/blockPresentation'
import type { BlockAppearanceInput } from '@/utilities/resolveBlockAppearance'

type GalleryBlockProps = {
  appearance?: BlockAppearanceInput | null
  aspectRatio?: 'square' | 'landscape' | 'portrait' | 'auto'
  blockType?: 'gallery'
  columns?: string | number
  disableInnerContainer?: boolean
  gap?: 'sm' | 'md' | 'lg'
  id?: string
  images?: Array<{
    id?: string
    image?: string | { url?: string }
    featured?: boolean
    caption?: string
  }>
  layoutSettings?: BlockLayoutSettingsInput | null
  lightbox?: boolean
  width?: 'content' | 'full'
}

export const GalleryBlock: React.FC<GalleryBlockProps> = (props) => {
  const { disableInnerContainer, id, images, lightbox, layoutSettings } = props
  const gap = getBlockGap(props as BlockPresentationProps)
  const aspectRatio = getBlockAspectRatio(props as BlockPresentationProps, 'auto') as GalleryBlockProps['aspectRatio']

  if (!images || images.length === 0) {
    return null
  }

  const galleryItems: ContentGalleryItem[] = images
    .filter((item) => item.image)
    .map((item) => ({
      id: typeof item.id === 'string' ? item.id : undefined,
      image:
        typeof item.image === 'object' && item.image && 'url' in item.image
          ? (item.image.url as string)
          : typeof item.image === 'string'
            ? item.image
            : '',
      featured: item.featured === true,
      caption: typeof item.caption === 'string' ? item.caption : undefined,
    }))
    .filter((item) => item.image)

  if (galleryItems.length === 0) {
    return null
  }

  const columnsNum = parseInt(getBlockColumns(props as BlockPresentationProps), 10)
  const validColumns = (columnsNum >= 2 && columnsNum <= 4 ? columnsNum : 3) as 2 | 3 | 4

  return (
    <BlockContentWrapper
      disableInnerContainer={disableInnerContainer}
      id={id ?? undefined}
      layoutSettings={layoutSettings}
    >
      <ContentGallery
        items={galleryItems}
        columns={validColumns}
        gap={gap}
        aspectRatio={aspectRatio}
        lightbox={lightbox}
      />
    </BlockContentWrapper>
  )
}
