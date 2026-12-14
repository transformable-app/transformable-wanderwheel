import React from 'react'

import { BlockContentWrapper } from '@/blocks/BlockContentWrapper'
import { ContentStats, type ContentStatsItem } from '@/components/Content/ContentStats'
import {
  getBlockColumns,
  getBlockGap,
  type BlockLayoutSettingsInput, type BlockPresentationProps,
} from '@/utilities/blockPresentation'
import type { BlockAppearanceInput } from '@/utilities/resolveBlockAppearance'

type StatsBlockProps = {
  appearance?: BlockAppearanceInput | null
  blockType?: 'stats'
  columns?: string | number
  disableInnerContainer?: boolean
  gap?: 'sm' | 'md' | 'lg'
  id?: string
  items?: Array<{
    id?: string
    label?: string
    value?: number
    description?: string
    icon?: string
  }>
  layoutSettings?: BlockLayoutSettingsInput | null
  width?: 'content' | 'full'
}

export const StatsBlock: React.FC<StatsBlockProps> = (props) => {
  const { disableInnerContainer, id, items, layoutSettings } = props
  const gap = getBlockGap(props as BlockPresentationProps)

  if (!items || items.length === 0) {
    return null
  }

  const statsItems: ContentStatsItem[] = items
    .filter((item) => item.label && typeof item.value === 'number')
    .map((item) => ({
      id: typeof item.id === 'string' ? item.id : undefined,
      label: typeof item.label === 'string' ? item.label : '',
      value: typeof item.value === 'number' ? item.value : 0,
      description: typeof item.description === 'string' ? item.description : undefined,
      icon: typeof item.icon === 'string' ? item.icon : undefined,
    }))

  if (statsItems.length === 0) {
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
      <ContentStats items={statsItems} columns={validColumns} gap={gap} />
    </BlockContentWrapper>
  )
}
