import type { BannerBlock as BannerBlockProps } from 'src/payload-types'

import { BlockContentWrapper } from '@/blocks/BlockContentWrapper'
import RichText from '@/components/RichText'
import { getBlockVariant, type BlockLayoutSettingsInput, type BlockPresentationProps } from '@/utilities/blockPresentation'
import type { BlockAppearanceInput } from '@/utilities/resolveBlockAppearance'
import { cn } from '@/utilities/ui'
import React from 'react'

type Props = {
  appearance?: BlockAppearanceInput | null
  className?: string
  disableInnerContainer?: boolean
  layoutSettings?: BlockLayoutSettingsInput | null
} & BannerBlockProps

export const BannerBlock: React.FC<Props> = (props) => {
  const { className, content, disableInnerContainer, id, layoutSettings } = props
  const style = getBlockVariant(props as BlockPresentationProps, 'info')

  return (
    <BlockContentWrapper
      className={cn('mx-auto my-8 w-full', className)}
      disableInnerContainer={disableInnerContainer}
      id={id ?? undefined}
      layoutSettings={layoutSettings}
      width="full"
    >
      <div
        className={cn('border py-3 px-6 flex items-center rounded', {
          'border-border bg-card': style === 'info',
          'border-error bg-error/30': style === 'error',
          'border-success bg-success/30': style === 'success',
          'border-warning bg-warning/30': style === 'warning',
        })}
      >
        <RichText data={content} enableGutter={false} enableProse={false} />
      </div>
    </BlockContentWrapper>
  )
}
