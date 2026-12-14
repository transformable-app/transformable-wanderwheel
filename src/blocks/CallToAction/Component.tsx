import NextImage from 'next/image'
import React from 'react'

import { BlockContentWrapper } from '@/blocks/BlockContentWrapper'
import type { CallToActionBlock as CTABlockProps, Media } from '@/payload-types'

import { CMSLink } from '@/components/Link'
import RichText from '@/components/RichText'
import { getMediaUrl } from '@/utilities/getMediaUrl'
import type { BlockLayoutSettingsInput } from '@/utilities/blockPresentation'
import type { BlockAppearanceInput } from '@/utilities/resolveBlockAppearance'

type Props = CTABlockProps & {
  appearance?: BlockAppearanceInput | null
  disableInnerContainer?: boolean
  layoutSettings?: BlockLayoutSettingsInput | null
}

export const CallToActionBlock: React.FC<Props> = (props) => {
  const {
    disableInnerContainer,
    id,
    layoutSettings,
    preHeading,
    heading,
    headingAccent,
    description,
    backgroundImage,
    links,
  } = props
  if (!heading && !headingAccent && !description) {
    return null
  }

  const backgroundMedia =
    backgroundImage && typeof backgroundImage === 'object' ? (backgroundImage as Media) : null
  const backgroundUrl =
    backgroundMedia && typeof backgroundMedia.url === 'string'
      ? getMediaUrl(backgroundMedia.url, backgroundMedia.updatedAt)
      : null

  return (
    <BlockContentWrapper
      className="!my-0"
      disableInnerContainer={disableInnerContainer}
      id={id ?? undefined}
      layoutSettings={layoutSettings}
    >
      <div className="relative overflow-hidden bg-[hsl(var(--block-accent))] text-[hsl(var(--block-accent-foreground))]">
        {backgroundUrl && (
          <div className="absolute inset-0">
            <NextImage src={backgroundUrl} alt="" fill className="object-cover" sizes="100vw" />
          </div>
        )}

        <div className="relative z-10 px-6 py-12 md:px-10 md:py-16 lg:px-14 lg:py-20">
          <div className="grid grid-cols-1 gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] lg:gap-12">
            <div>
              {preHeading && (
                <p className="mb-4 text-sm font-semibold uppercase tracking-[0.26em] text-[hsl(var(--block-accent-foreground))]">
                  {preHeading}
                </p>
              )}
              <h2 className="font-anton uppercase leading-none">
                {heading && (
                  <span className="block text-[hsl(var(--block-surface-foreground))] text-[clamp(2.4rem,6.8vw,7rem)]">
                    {heading}
                  </span>
                )}
                {headingAccent && (
                  <span className="block -mt-[0.08em] text-[hsl(var(--block-accent-foreground))] text-[clamp(2.4rem,6.8vw,7rem)]">
                    {headingAccent}
                  </span>
                )}
              </h2>
            </div>

            <div className="flex h-full flex-col text-[hsl(var(--block-accent-foreground))]">
              {description && (
                <RichText
                  data={description}
                  enableGutter={false}
                  enableProse={false}
                  className="[&_p]:text-[clamp(1rem,1.4vw,1.75rem)] [&_p]:leading-[1.35] [&_p]:font-semibold [&_p:not(:first-child)]:mt-8"
                />
              )}
              {Array.isArray(links) && links.length > 0 && (
                <div className="mt-auto pt-8">
                  <ul className="hero-slider-buttons flex flex-wrap justify-end gap-4 [&_.hero-slider-btn-default]:rounded-2xl [&_.hero-slider-btn-default]:bg-[hsl(var(--block-accent-foreground))] [&_.hero-slider-btn-default]:font-inter [&_.hero-slider-btn-default]:font-bold [&_.hero-slider-btn-default]:text-base [&_.hero-slider-btn-default]:text-[hsl(var(--block-accent))] [&_.hero-slider-btn-outline]:rounded-2xl [&_.hero-slider-btn-outline]:border [&_.hero-slider-btn-outline]:border-[hsl(var(--block-accent-foreground))] [&_.hero-slider-btn-outline]:bg-[hsl(var(--block-accent))] [&_.hero-slider-btn-outline]:font-inter [&_.hero-slider-btn-outline]:font-bold [&_.hero-slider-btn-outline]:text-base [&_.hero-slider-btn-outline]:text-[hsl(var(--block-accent-foreground))]">
                    {links.map(({ link }, i) => {
                      const linkObj = typeof link === 'object' && link !== null ? link : {}
                      const isOutline =
                        typeof linkObj === 'object' &&
                        linkObj !== null &&
                        'appearance' in linkObj &&
                        linkObj.appearance === 'outline'

                      return (
                        <li key={i}>
                          <CMSLink
                            {...linkObj}
                            className={
                              isOutline ? 'hero-slider-btn-outline' : 'hero-slider-btn-default'
                            }
                          />
                        </li>
                      )
                    })}
                  </ul>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </BlockContentWrapper>
  )
}
