'use client'

import { Banner } from '@payloadcms/ui/elements/Banner'
import React from 'react'

import { ContentTestimonials, type ContentTestimonialItem } from '@/components/Content/ContentTestimonials'

export type TestimonialsBlockPreviewProps = {
  displayMode?: 'single' | 'carousel'
  testimonial?: {
    quote?: unknown
    author?: string
    role?: string
    company?: string
  }
  testimonials?: Array<{
    id?: string
    quote?: unknown
    author?: string
    role?: string
    company?: string
  }>
  backgroundImage?: string | { url?: string }
  squareBottom?: boolean
  width?: 'content' | 'full'
}

export const TestimonialsBlockPreview: React.FC<TestimonialsBlockPreviewProps> = (props) => {
  const {
    displayMode = 'single',
    testimonial,
    testimonials = [],
    backgroundImage,
    squareBottom = false,
    width = 'content',
  } = props

  const sourceItems =
    displayMode === 'single'
      ? testimonial
        ? [testimonial]
        : []
      : testimonials

  if (!sourceItems || sourceItems.length === 0) {
    return (
      <Banner type="info">
        <p>No testimonials configured. Add content to see the preview.</p>
      </Banner>
    )
  }

  const testimonialItems: ContentTestimonialItem[] = sourceItems
    .filter((item) => item.author && item.quote)
    .map((item) => ({
      id:
        'id' in item && typeof item.id === 'string'
          ? item.id
          : undefined,
      quote: item.quote ? (
        <div>{typeof item.quote === 'string' ? item.quote : 'Rich text content'}</div>
      ) : null,
      author: typeof item.author === 'string' ? item.author : '',
      role: typeof item.role === 'string' ? item.role : undefined,
      company: typeof item.company === 'string' ? item.company : undefined,
    }))

  if (testimonialItems.length === 0) {
    return (
      <Banner type="info">
        <p>No valid testimonials configured. Please add items with quotes and authors.</p>
      </Banner>
    )
  }

  const backgroundImageUrl =
    typeof backgroundImage === 'object' && backgroundImage && 'url' in backgroundImage
      ? (backgroundImage.url as string)
      : undefined

  return (
    <div className="p-4">
      <Banner type="success" className="mb-4">
        <p>
          Testimonials Preview ({testimonialItems.length} item
          {testimonialItems.length > 1 ? 's' : ''}, {displayMode}) - Width:{' '}
          {width === 'content' ? 'Content' : 'Full'}
        </p>
      </Banner>
      <div className={width === 'content' ? 'max-w-[1200px] mx-auto' : 'w-full'}>
        <ContentTestimonials
          items={displayMode === 'single' ? [testimonialItems[0]!] : testimonialItems}
          mode={displayMode}
          backgroundImage={backgroundImageUrl}
          squareBottom={squareBottom}
        />
      </div>
    </div>
  )
}

export default TestimonialsBlockPreview
