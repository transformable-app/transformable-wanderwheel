'use client'

import React, { useCallback, useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { XIcon } from 'lucide-react'

import {
  Carousel,
  CarouselContent,
  CarouselItem,
  CarouselNext,
  CarouselPrevious,
} from '@/components/ui/carousel'
import { cn } from '@/utilities/ui'

import { blockPresentationStyles } from '@/blocks/BlockPresentationShell'

export type BusinessPhotosGridItem = {
  src: string
  caption?: string | null
}

export type BusinessPhotosGridProps = {
  columns?: string | null
  items: BusinessPhotosGridItem[]
  variant?: 'carousel' | 'grid' | 'masonry' | 'twoColumn'
}

const gridColumnClasses = (columns?: string | null, variant?: BusinessPhotosGridProps['variant']) => {
  if (variant === 'twoColumn') {
    return 'grid-cols-1 sm:grid-cols-2'
  }

  switch (columns) {
    case '2':
      return 'grid-cols-1 sm:grid-cols-2'
    case '3':
      return 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3'
    case '4':
    default:
      return 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-4'
  }
}

export const BusinessPhotosGrid: React.FC<BusinessPhotosGridProps> = ({
  columns,
  items,
  variant = 'grid',
}) => {
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null)

  const closeLightbox = useCallback(() => {
    setSelectedIndex(null)
  }, [])

  const goToPrevious = useCallback(() => {
    setSelectedIndex((current) => {
      if (current === null) return null
      return current > 0 ? current - 1 : items.length - 1
    })
  }, [items.length])

  const goToNext = useCallback(() => {
    setSelectedIndex((current) => {
      if (current === null) return null
      return current < items.length - 1 ? current + 1 : 0
    })
  }, [items.length])

  useEffect(() => {
    if (selectedIndex === null) return

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeLightbox()
      else if (e.key === 'ArrowLeft') goToPrevious()
      else if (e.key === 'ArrowRight') goToNext()
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [selectedIndex, closeLightbox, goToPrevious, goToNext])

  if (!items.length) return null

  const current = selectedIndex !== null ? items[selectedIndex] : null

  const openLightbox = (index: number) => {
    setSelectedIndex(index)
  }

  const photoButtonClass = cn(
    'group relative block aspect-[4/3] w-full overflow-hidden rounded-lg p-0 text-left',
    blockPresentationStyles.cardBorder,
    blockPresentationStyles.surfaceMuted,
    'cursor-pointer transition-opacity hover:opacity-95 focus:outline-none focus-visible:ring-2 focus:ring-ring',
  )

  const renderPhotoButton = (item: BusinessPhotosGridItem, index: number) => (
    <button
      type="button"
      key={`${item.src}-${index}`}
      className={photoButtonClass}
      onClick={() => openLightbox(index)}
      aria-label={
        item.caption ? `Open photo: ${item.caption}` : `Open photo ${index + 1} of ${items.length}`
      }
    >
      <img
        alt={item.caption || `Business photo ${index + 1}`}
        className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
        loading="lazy"
        src={item.src}
      />
      {item.caption ? (
        <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-black/55 p-3 text-sm font-medium text-white">
          {item.caption}
        </div>
      ) : null}
    </button>
  )

  const lightbox =
    current && selectedIndex !== null ? (
      <div className="fixed inset-0 z-50 m-0 flex flex-col bg-black/90 p-0" role="presentation">
        <div className="flex shrink-0 justify-end pr-2 pt-[max(1rem,env(safe-area-inset-top))]">
          <button
            type="button"
            onClick={closeLightbox}
            className="flex size-10 shrink-0 items-center justify-center rounded-md text-white transition-colors hover:bg-white/10 hover:text-gray-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-white/80"
            aria-label="Close lightbox"
          >
            <XIcon aria-hidden className="size-6" strokeWidth={2} />
          </button>
        </div>

        <div
          className="relative flex min-h-0 flex-1 items-center justify-center px-4 pb-4"
          onClick={closeLightbox}
          role="presentation"
        >
          {items.length > 1 ? (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation()
                goToPrevious()
              }}
              className="absolute top-1/2 left-4 z-10 -translate-y-1/2 rounded-full bg-black/50 p-4 text-white transition-colors hover:bg-black/70 hover:text-gray-300"
              aria-label="Previous image"
            >
              <svg
                xmlns="http://www.w3.org/2000/svg"
                className="h-6 w-6"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
              >
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
              </svg>
            </button>
          ) : null}

          {items.length > 1 ? (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation()
                goToNext()
              }}
              className="absolute top-1/2 right-4 z-10 -translate-y-1/2 rounded-full bg-black/50 p-4 text-white transition-colors hover:bg-black/70 hover:text-gray-300"
              aria-label="Next image"
            >
              <svg
                xmlns="http://www.w3.org/2000/svg"
                className="h-6 w-6"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
              >
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
              </svg>
            </button>
          ) : null}

          <div
            className="relative flex max-h-full max-w-7xl flex-col items-center"
            onClick={(e) => e.stopPropagation()}
            role="presentation"
          >
            <img
              alt={current.caption || `Business photo ${selectedIndex + 1}`}
              className="max-h-[85vh] max-w-full object-contain"
              src={current.src}
            />
            {current.caption ? (
              <div className="mt-4 max-w-2xl px-4 text-center text-lg text-white">{current.caption}</div>
            ) : null}
            {items.length > 1 ? (
              <div className="mt-2 text-sm text-white/70">
                {selectedIndex + 1} / {items.length}
              </div>
            ) : null}
          </div>
        </div>
      </div>
    ) : null

  let gallery: React.ReactNode = null

  if (variant === 'carousel') {
    gallery = (
      <Carousel className="w-full">
        <CarouselContent>
          {items.map((item, index) => (
            <CarouselItem className="basis-full sm:basis-1/2 lg:basis-1/3" key={`${item.src}-${index}`}>
              {renderPhotoButton(item, index)}
            </CarouselItem>
          ))}
        </CarouselContent>
        {items.length > 1 ? (
          <>
            <CarouselPrevious />
            <CarouselNext />
          </>
        ) : null}
      </Carousel>
    )
  } else if (variant === 'masonry') {
    gallery = (
      <div className="columns-1 gap-3 sm:columns-2 lg:columns-3">
        {items.map((item, index) => (
          <div className="mb-3 break-inside-avoid" key={`${item.src}-${index}`}>
            {renderPhotoButton(item, index)}
          </div>
        ))}
      </div>
    )
  } else {
    gallery = (
      <div className={cn('grid gap-3', gridColumnClasses(columns, variant))}>
        {items.map((item, index) => renderPhotoButton(item, index))}
      </div>
    )
  }

  return (
    <>
      {gallery}
      {lightbox && typeof document !== 'undefined' ? createPortal(lightbox, document.body) : null}
    </>
  )
}
