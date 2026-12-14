import type { StaticImageData } from 'next/image'

import React from 'react'

import { BlockContentWrapper } from '@/blocks/BlockContentWrapper'
import RichText from '@/components/RichText'

import type { MediaBlock as MediaBlockProps } from '@/payload-types'

import { Media } from '../../components/Media'
import type { BlockLayoutSettingsInput } from '@/utilities/blockPresentation'
import type { BlockAppearanceInput } from '@/utilities/resolveBlockAppearance'
import { cn } from '@/utilities/ui'

type Props = MediaBlockProps & {
  appearance?: BlockAppearanceInput | null
  breakout?: boolean
  captionClassName?: string
  className?: string
  disableInnerContainer?: boolean
  enableGutter?: boolean
  imgClassName?: string
  layoutSettings?: BlockLayoutSettingsInput | null
  staticImage?: StaticImageData
}

export const MediaBlock: React.FC<Props> = (props) => {
  const {
    captionClassName,
    className,
    disableInnerContainer,
    enableGutter = true,
    imgClassName,
    id,
    layoutSettings,
    media,
    staticImage,
  } = props

  let caption
  if (media && typeof media === 'object') caption = media.caption

  return (
    <BlockContentWrapper
      className={cn(!enableGutter && 'w-full', className)}
      disableInnerContainer={disableInnerContainer}
      id={id ?? undefined}
      layoutSettings={layoutSettings}
      width={enableGutter ? 'content' : 'full'}
    >
      {(media || staticImage) && (
        <Media
          imgClassName={cn('border border-border rounded-[0.8rem]', imgClassName)}
          resource={media}
          src={staticImage}
        />
      )}
      {caption && (
        <div className={cn('mt-6', captionClassName)}>
          <RichText data={caption} enableGutter={false} />
        </div>
      )}
    </BlockContentWrapper>
  )
}
