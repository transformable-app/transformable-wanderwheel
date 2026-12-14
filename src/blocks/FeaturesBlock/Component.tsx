import React from 'react'
import type { DefaultTypedEditorState } from '@payloadcms/richtext-lexical'

import { BlockContentWrapper } from '@/blocks/BlockContentWrapper'
import { ContentFeatures, type ContentFeatureItem } from '@/components/Content/ContentFeatures'
import RichText from '@/components/RichText'
import {
  getBlockColumns,
  getBlockVariant,
  type BlockLayoutSettingsInput, type BlockPresentationProps,
} from '@/utilities/blockPresentation'
import type { BlockAppearanceInput } from '@/utilities/resolveBlockAppearance'

type FeaturesBlockProps = {
  appearance?: BlockAppearanceInput | null
  blockType?: 'features'
  columns?: string | number
  disableInnerContainer?: boolean
  id?: string
  items?: Array<{
    id?: string
    title?: string
    description?: DefaultTypedEditorState
    icon?: string
  }>
  layout?: 'grid' | 'list'
  layoutSettings?: BlockLayoutSettingsInput | null
  width?: 'content' | 'full'
}

export const FeaturesBlock: React.FC<FeaturesBlockProps> = (props) => {
  const { disableInnerContainer, id, items, layoutSettings } = props
  const layout = getBlockVariant(props as BlockPresentationProps, 'grid') as 'grid' | 'list'

  if (!items || items.length === 0) {
    return null
  }

  const featureItems: ContentFeatureItem[] = items
    .filter((item) => item.title && item.description)
    .map((item) => ({
      id: typeof item.id === 'string' ? item.id : undefined,
      title: typeof item.title === 'string' ? item.title : '',
      description: item.description ? <RichText data={item.description} enableGutter={false} /> : null,
      icon: typeof item.icon === 'string' ? item.icon : undefined,
    }))

  if (featureItems.length === 0) {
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
      <ContentFeatures items={featureItems} layout={layout} columns={validColumns} />
    </BlockContentWrapper>
  )
}

