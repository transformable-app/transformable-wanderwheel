'use client'

import Image from 'next/image'
import React, { useCallback, useEffect, useState } from 'react'

import { CMSLink } from '@/components/Link'
import { cn } from '@/utilities/ui'

type MediaGridLink = Pick<
  React.ComponentProps<typeof CMSLink>,
  'newTab' | 'reference' | 'type' | 'url'
>

export type MediaGridItem = {
  id?: string | null
  media: {
    url?: string | null
    alt?: string | null
    width?: number | null
    height?: number | null
  }
  columns?: string | number | null
  caption?: string | null
  behavior?: 'none' | 'link' | 'lightbox' | null
  link?: MediaGridLink | null
}

type MediaGridClientProps = {
  items: MediaGridItem[]
  gap?: 'sm' | 'md' | 'lg' | null
  aspectRatio?: 'square' | 'landscape' | 'portrait' | null
}

const gapClasses = {
  sm: 'gap-2',
  md: 'gap-4',
  lg: 'gap-6',
}

const aspectRatioClasses = {
  square: 'aspect-square',
  landscape: 'aspect-[4/3] md:aspect-[16/10]',
  portrait: 'aspect-[3/4]',
}

const columnSpanClasses = {
  1: 'md:col-span-1',
  2: 'md:col-span-2',
  3: 'md:col-span-3',
}

const getColumnSpan = (columns: MediaGridItem['columns']): 1 | 2 | 3 => {
  const parsed = typeof columns === 'string' ? parseInt(columns, 10) : columns

  if (parsed === 2 || parsed === 3) return parsed

  return 1
}

export const MediaGridBlockClient: React.FC<MediaGridClientProps> = ({
  items,
  gap = 'md',
  aspectRatio = 'landscape',
}) => {
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null)
  const lightboxItems = items
    .map((item, index) => ({ ...item, index }))
    .filter((item) => item.behavior === 'lightbox')

  const selectedItem = selectedIndex !== null ? items[selectedIndex] : null

  const closeLightbox = useCallback(() => {
    setSelectedIndex(null)
  }, [])

  const selectAdjacentLightboxItem = useCallback(
    (direction: 'previous' | 'next') => {
      setSelectedIndex((currentIndex) => {
        if (currentIndex === null || lightboxItems.length === 0) return null

        const currentLightboxIndex = lightboxItems.findIndex((item) => item.index === currentIndex)
        const nextLightboxIndex =
          direction === 'next'
            ? (currentLightboxIndex + 1) % lightboxItems.length
            : (currentLightboxIndex - 1 + lightboxItems.length) % lightboxItems.length

        return lightboxItems[nextLightboxIndex]?.index ?? currentIndex
      })
    },
    [lightboxItems],
  )

  useEffect(() => {
    if (selectedIndex === null) return

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeLightbox()
      if (event.key === 'ArrowLeft') selectAdjacentLightboxItem('previous')
      if (event.key === 'ArrowRight') selectAdjacentLightboxItem('next')
    }

    window.addEventListener('keydown', handleKeyDown)

    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [closeLightbox, selectAdjacentLightboxItem, selectedIndex])

  return (
    <>
      <div className={cn('grid grid-cols-1 md:grid-cols-3', gapClasses[gap || 'md'])}>
        {items.map((item, index) => {
          const columnSpan = getColumnSpan(item.columns)
          const image = (
            <Image
              src={item.media.url || ''}
              alt={item.media.alt || item.caption || ''}
              fill
              className="object-cover transition-transform duration-300 group-hover:scale-105"
              sizes={
                columnSpan === 3
                  ? '(max-width: 768px) 100vw, 100vw'
                  : columnSpan === 2
                    ? '(max-width: 768px) 100vw, 66vw'
                    : '(max-width: 768px) 100vw, 33vw'
              }
            />
          )
          const frame = (
            <div
              className={cn(
                'group relative overflow-hidden rounded-[0.8rem] border border-border bg-muted',
                aspectRatioClasses[aspectRatio || 'landscape'],
              )}
            >
              {image}
              {item.caption && (
                <div className="absolute inset-x-0 bottom-0 bg-black/65 px-4 py-3 text-sm leading-snug text-white">
                  {item.caption}
                </div>
              )}
            </div>
          )

          return (
            <div
              className={cn('min-w-0', columnSpanClasses[columnSpan])}
              key={item.id || `${item.media.url}-${index}`}
            >
              {item.behavior === 'link' && item.link ? (
                <CMSLink {...item.link} className="block">
                  {frame}
                </CMSLink>
              ) : item.behavior === 'lightbox' ? (
                <button
                  type="button"
                  className="block w-full border-0 bg-transparent p-0 text-left"
                  onClick={() => setSelectedIndex(index)}
                  aria-label={item.caption || item.media.alt || 'Open image in lightbox'}
                >
                  {frame}
                </button>
              ) : (
                frame
              )}
            </div>
          )
        })}
      </div>

      {selectedItem?.media.url && selectedIndex !== null && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 p-4"
          onClick={closeLightbox}
        >
          <button
            type="button"
            onClick={closeLightbox}
            className="absolute right-4 top-4 z-10 p-2 text-3xl leading-none text-white transition-colors hover:text-white/75"
            aria-label="Close lightbox"
          >
            x
          </button>

          {lightboxItems.length > 1 && (
            <>
              <button
                type="button"
                onClick={(event) => {
                  event.stopPropagation()
                  selectAdjacentLightboxItem('previous')
                }}
                className="absolute left-4 top-1/2 z-10 -translate-y-1/2 rounded-full bg-black/50 px-4 py-3 text-2xl leading-none text-white transition-colors hover:bg-black/70"
                aria-label="Previous image"
              >
                {'<'}
              </button>
              <button
                type="button"
                onClick={(event) => {
                  event.stopPropagation()
                  selectAdjacentLightboxItem('next')
                }}
                className="absolute right-4 top-1/2 z-10 -translate-y-1/2 rounded-full bg-black/50 px-4 py-3 text-2xl leading-none text-white transition-colors hover:bg-black/70"
                aria-label="Next image"
              >
                {'>'}
              </button>
            </>
          )}

          <figure
            className="flex max-h-full max-w-7xl flex-col items-center"
            onClick={(event) => event.stopPropagation()}
          >
            <Image
              src={selectedItem.media.url}
              alt={selectedItem.media.alt || selectedItem.caption || ''}
              width={selectedItem.media.width || 1400}
              height={selectedItem.media.height || 900}
              className="max-h-[85vh] max-w-full object-contain"
              priority
            />
            {selectedItem.caption && (
              <figcaption className="mt-4 max-w-2xl px-4 text-center text-lg text-white">
                {selectedItem.caption}
              </figcaption>
            )}
          </figure>
        </div>
      )}
    </>
  )
}
