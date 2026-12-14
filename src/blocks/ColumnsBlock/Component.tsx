import React from 'react'
import type { DefaultTypedEditorState } from '@payloadcms/richtext-lexical'

import { BlockContentWrapper } from '@/blocks/BlockContentWrapper'
import { ContentColumns, type ContentColumnItem } from '@/components/Content/ContentColumns'
import RichText from '@/components/RichText'
import {
  getBlockColumns,
  getBlockGap,
  type BlockLayoutSettingsInput, type BlockPresentationProps,
} from '@/utilities/blockPresentation'
import type { BlockAppearanceInput } from '@/utilities/resolveBlockAppearance'

type ColumnsBlockProps = {
  appearance?: BlockAppearanceInput | null
  blockType?: 'columns'
  columns?: string | number
  disableInnerContainer?: boolean
  gap?: 'sm' | 'md' | 'lg'
  id?: string
  items?: Array<{
    id?: string
    title?: string
    description?: string
    content?: DefaultTypedEditorState
    image?: string | { url?: string }
  }>
  layoutSettings?: BlockLayoutSettingsInput | null
  width?: 'content' | 'full'
}

export const ColumnsBlock: React.FC<ColumnsBlockProps> = (props) => {
  const { disableInnerContainer, id, items, layoutSettings } = props
  const gap = getBlockGap(props as BlockPresentationProps)

  if (!items || items.length === 0) {
    return null
  }

  const columnItems: ContentColumnItem[] = items.map((item) => ({
    id: typeof item.id === 'string' ? item.id : undefined,
    title: typeof item.title === 'string' ? item.title : undefined,
    description: typeof item.description === 'string' ? item.description : undefined,
    content: item.content ? <RichText data={item.content} enableGutter={false} /> : undefined,
    image:
      typeof item.image === 'object' && item.image && 'url' in item.image
        ? (item.image.url as string)
        : undefined,
  }))

  const columnsNum = parseInt(getBlockColumns(props as BlockPresentationProps), 10)
  const validColumns = (columnsNum >= 1 && columnsNum <= 4 ? columnsNum : 3) as 1 | 2 | 3 | 4

  return (
    <BlockContentWrapper
      disableInnerContainer={disableInnerContainer}
      id={id ?? undefined}
      layoutSettings={layoutSettings}
    >
      <ContentColumns items={columnItems} columns={validColumns} gap={gap} />
    </BlockContentWrapper>
  )
}
