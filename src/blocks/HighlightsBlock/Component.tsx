import NextImage from 'next/image'
import React from 'react'

import configPromise from '@payload-config'
import { getPayload } from 'payload'

import { BlockContentWrapper } from '@/blocks/BlockContentWrapper'
import type { HighlightsBlock as HighlightsBlockType, Media } from '@/payload-types'

import { getMediaUrl } from '@/utilities/getMediaUrl'
import type { BlockLayoutSettingsInput } from '@/utilities/blockPresentation'
import type { BlockAppearanceInput } from '@/utilities/resolveBlockAppearance'

async function resolveBackgroundMedia(
  backgroundImage: string | Media | null | undefined,
): Promise<Media | null> {
  if (!backgroundImage) return null
  if (typeof backgroundImage === 'object') {
    if (backgroundImage?.url) return backgroundImage as Media

    if (backgroundImage?.id) {
      const payload = await getPayload({ config: configPromise })
      const doc = await payload.findByID({
        collection: 'media',
        id: backgroundImage.id,
        depth: 0,
      })
      return doc ? (doc as Media) : null
    }

    return null
  }

  const payload = await getPayload({ config: configPromise })
  const doc = await payload.findByID({
    collection: 'media',
    id: backgroundImage,
    depth: 0,
  })
  return doc ? (doc as Media) : null
}

export async function HighlightsBlock(
  props: HighlightsBlockType & {
    appearance?: BlockAppearanceInput | null
    disableInnerContainer?: boolean
    layoutSettings?: BlockLayoutSettingsInput | null
  },
) {
  const { disableInnerContainer, id, layoutSettings, titleTop, titleBottom, details, highlights } = props

  if (!highlights || highlights.length === 0) {
    return null
  }

  const cardsWithMedia = await Promise.all(
    highlights.map(async (card) => {
      const bgMedia = await resolveBackgroundMedia(card.backgroundImage)
      const backgroundUrl = bgMedia?.url
        ? getMediaUrl(bgMedia.url, bgMedia.updatedAt)
        : bgMedia?.filename
          ? getMediaUrl(`/media/${bgMedia.filename}`, bgMedia.updatedAt)
          : null
      return { card, backgroundUrl }
    }),
  )

  return (
    <BlockContentWrapper
      disableInnerContainer={disableInnerContainer}
      id={id ?? undefined}
      layoutSettings={layoutSettings}
    >
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-6 rounded-[2rem] bg-[hsl(var(--block-surface))] p-8 text-[hsl(var(--block-surface-foreground))] md:p-10 lg:py-12 lg:pr-12 lg:pl-8">
          <h2
            className="uppercase leading-none"
            style={{
              fontFamily: 'var(--font-heading)',
              fontWeight: 400,
              fontSize: 'clamp(3rem, 7vw, 120px)',
            }}
          >
            <span className="block text-[hsl(var(--block-surface-foreground))]">{titleTop}</span>
            <span className="block text-[hsl(var(--block-accent))]">{titleBottom}</span>
          </h2>

          {details && details.length > 0 && (
            <div className="mt-10 space-y-5">
              {details.map((item, index) => (
                <div key={item.id || index}>
                  <p className="text-[hsl(var(--block-accent))] text-sm md:text-base font-semibold uppercase tracking-wide">
                    {item.label}
                  </p>
                  <p className="text-[hsl(var(--block-surface-foreground))] mt-1 text-3xl md:text-5xl font-semibold uppercase leading-tight tracking-wide">
                    {item.value}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-6 grid grid-cols-1 sm:grid-cols-2 gap-1.5">
          {cardsWithMedia.map(({ card, backgroundUrl }, index) => (
            <article
              key={card.id || index}
              className="relative rounded-[1.75rem] bg-[hsl(var(--block-card-background))] text-[hsl(var(--block-card-foreground))] p-6 md:p-8 flex flex-col min-h-[220px] overflow-hidden"
            >
              {backgroundUrl && (
                <div className="absolute inset-0 z-0">
                  <NextImage
                    src={backgroundUrl}
                    alt=""
                    fill
                    className="object-cover"
                    sizes="(max-width: 1024px) 100vw, 33vw"
                  />
                </div>
              )}
              <div className="relative z-10">
                <h3 className="text-3xl md:text-4xl font-bold uppercase leading-none">
                  {card.title}
                </h3>
                <p className="mt-6 text-lg md:text-xl font-semibold leading-tight">
                  {card.description}
                </p>
              </div>
            </article>
          ))}
        </div>
      </div>
    </BlockContentWrapper>
  )
}
