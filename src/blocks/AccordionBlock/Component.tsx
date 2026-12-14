import React from 'react'
import type { DefaultTypedEditorState } from '@payloadcms/richtext-lexical'

import { BlockContentWrapper } from '@/blocks/BlockContentWrapper'
import { ContentAccordion, type ContentAccordionItem } from '@/components/Content/ContentAccordion'
import RichText from '@/components/RichText'
import type { BlockLayoutSettingsInput } from '@/utilities/blockPresentation'
import type { BlockAppearanceInput } from '@/utilities/resolveBlockAppearance'

type AccordionBlockProps = {
  appearance?: BlockAppearanceInput | null
  blockType?: 'accordion'
  collapsible?: boolean
  disableInnerContainer?: boolean
  id?: string
  items?: Array<{
    id?: string
    title?: string
    description?: string
    content?: DefaultTypedEditorState
  }>
  layoutSettings?: BlockLayoutSettingsInput | null
  type?: 'single' | 'multiple'
  width?: 'content' | 'full'
}

export const AccordionBlock: React.FC<AccordionBlockProps> = (props) => {
  const { disableInnerContainer, id, items, type, collapsible, layoutSettings } = props

  if (!items || items.length === 0) {
    return null
  }

  const accordionItems: ContentAccordionItem[] = items.map((item) => ({
    id: typeof item.id === 'string' ? item.id : undefined,
    title: typeof item.title === 'string' ? item.title : '',
    description: typeof item.description === 'string' ? item.description : undefined,
    content: item.content ? <RichText data={item.content} enableGutter={false} /> : null,
  }))

  return (
    <BlockContentWrapper
      disableInnerContainer={disableInnerContainer}
      id={id ?? undefined}
      layoutSettings={layoutSettings}
    >
      <ContentAccordion items={accordionItems} type={type} collapsible={collapsible} />
    </BlockContentWrapper>
  )
}
