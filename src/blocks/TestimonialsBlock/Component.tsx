import React from 'react'
import type { DefaultTypedEditorState } from '@payloadcms/richtext-lexical'

import { BlockContentWrapper } from '@/blocks/BlockContentWrapper'
import { ContentTestimonials, type ContentTestimonialItem } from '@/components/Content/ContentTestimonials'
import RichText from '@/components/RichText'
import { getBlockVariant, type BlockLayoutSettingsInput, type BlockPresentationProps } from '@/utilities/blockPresentation'
import type { BlockAppearanceInput } from '@/utilities/resolveBlockAppearance'

type TestimonialsBlockProps = {
  appearance?: BlockAppearanceInput | null
  backgroundImage?: string | { url?: string }
  blockType?: 'testimonials'
  disableInnerContainer?: boolean
  displayMode?: 'single' | 'carousel'
  id?: string
  layoutSettings?: BlockLayoutSettingsInput | null
  squareBottom?: boolean
  testimonial?: {
    quote?: DefaultTypedEditorState
    author?: string
    role?: string
    company?: string
  }
  testimonials?: Array<{
    id?: string
    quote?: DefaultTypedEditorState
    author?: string
    role?: string
    company?: string
  }>
  width?: 'content' | 'full'
}

export const TestimonialsBlock: React.FC<TestimonialsBlockProps> = (props) => {
  const {
    disableInnerContainer,
    id,
    layoutSettings,
    testimonial,
    testimonials = [],
    backgroundImage,
    squareBottom = false,
  } = props
  const displayMode = getBlockVariant(props as BlockPresentationProps, 'single') as 'single' | 'carousel'

  const sourceItems = displayMode === 'single' ? (testimonial ? [testimonial] : []) : testimonials

  const testimonialItems: ContentTestimonialItem[] = sourceItems
    .filter((item) => item.author && item.quote)
    .map((item) => ({
      id:
        'id' in item && typeof item.id === 'string'
          ? item.id
          : undefined,
      quote: item.quote ? <RichText data={item.quote} enableGutter={false} /> : null,
      author: typeof item.author === 'string' ? item.author : '',
      role: typeof item.role === 'string' ? item.role : undefined,
      company: typeof item.company === 'string' ? item.company : undefined,
    }))

  if (testimonialItems.length === 0) {
    return null
  }

  const backgroundImageUrl =
    typeof backgroundImage === 'object' && backgroundImage && 'url' in backgroundImage
      ? (backgroundImage.url as string)
      : undefined

  return (
    <BlockContentWrapper
      className="!my-0"
      disableInnerContainer={disableInnerContainer}
      id={id ?? undefined}
      layoutSettings={layoutSettings}
    >
      <ContentTestimonials
        items={displayMode === 'single' ? [testimonialItems[0]!] : testimonialItems}
        mode={displayMode}
        backgroundImage={backgroundImageUrl}
        squareBottom={squareBottom}
      />
    </BlockContentWrapper>
  )
}
