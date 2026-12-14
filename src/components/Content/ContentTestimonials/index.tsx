'use client'

import React from 'react'
import {
  Carousel,
  CarouselContent,
  CarouselItem,
  CarouselNext,
  CarouselPrevious,
} from '@/components/ui/carousel'
import { cn } from '@/utilities/ui'

export type ContentTestimonialItem = {
  id?: string
  quote: React.ReactNode
  author: string
  role?: string
  company?: string
}

export type ContentTestimonialsProps = {
  items: ContentTestimonialItem[]
  className?: string
  mode?: 'single' | 'carousel'
  backgroundImage?: string
  squareBottom?: boolean
}

const TestimonialSlide: React.FC<{ item: ContentTestimonialItem }> = ({ item }) => {
  return (
    <div className="mx-auto flex min-h-[320px] w-full max-w-5xl flex-col items-center justify-center text-center">
      <div className="flex w-full items-start justify-center gap-3 text-xl font-semibold leading-snug md:text-4xl">
        <span className="shrink-0 text-4xl leading-none md:text-6xl">&ldquo;</span>
        <div className="[&_p]:m-0 [&_h2]:m-0 [&_h3]:m-0 [&_h4]:m-0">{item.quote}</div>
        <span className="shrink-0 self-end text-4xl leading-none md:text-6xl">&rdquo;</span>
      </div>
      <div className="mt-8 text-center">
        <p className="text-xl font-semibold md:text-3xl">{item.author}</p>
        {(item.role || item.company) && (
          <p className="mt-2 text-xs font-semibold uppercase tracking-[0.18em] md:text-sm">
            {[item.role, item.company].filter(Boolean).join(', ')}
          </p>
        )}
      </div>
    </div>
  )
}

export const ContentTestimonials: React.FC<ContentTestimonialsProps> = ({
  items,
  className,
  mode = 'single',
  backgroundImage,
  squareBottom = false,
}) => {
  if (!items || items.length === 0) {
    return null
  }

  const renderItem = (item: ContentTestimonialItem, index: number) => (
    <TestimonialSlide item={item} key={item.id || index} />
  )

  return (
    <section
      className={cn(
        'relative overflow-hidden rounded-[28px] bg-[hsl(var(--block-accent))] px-6 py-10 text-[hsl(var(--block-accent-foreground))] md:px-12 md:py-14',
        squareBottom && 'rounded-b-none',
        className,
      )}
    >
      {backgroundImage && (
        <div
          className="absolute inset-0 bg-cover bg-center"
          style={{ backgroundImage: `url(${backgroundImage})` }}
        />
      )}
      <div className="relative z-10">
        {mode === 'carousel' && items.length > 1 ? (
          <Carousel
            className="w-full"
            opts={{
              align: 'start',
              loop: true,
            }}
          >
            <CarouselContent>
              {items.map((item, index) => (
                <CarouselItem key={item.id || index}>{renderItem(item, index)}</CarouselItem>
              ))}
            </CarouselContent>
            <CarouselPrevious className="left-2 border-white/60 bg-white/20 text-white hover:bg-white/30 hover:text-white md:left-4" />
            <CarouselNext className="right-2 border-white/60 bg-white/20 text-white hover:bg-white/30 hover:text-white md:right-4" />
          </Carousel>
        ) : (
          renderItem(items[0]!, 0)
        )}
      </div>
    </section>
  )
}
