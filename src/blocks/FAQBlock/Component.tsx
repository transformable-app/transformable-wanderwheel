import React from 'react'
import type { DefaultTypedEditorState } from '@payloadcms/richtext-lexical'

import { BlockContentWrapper } from '@/blocks/BlockContentWrapper'
import { ContentFAQ, type ContentFAQItem } from '@/components/Content/ContentFAQ'
import RichText from '@/components/RichText'
import type { BlockLayoutSettingsInput } from '@/utilities/blockPresentation'
import type { BlockAppearanceInput } from '@/utilities/resolveBlockAppearance'

type FAQBlockProps = {
  appearance?: BlockAppearanceInput | null
  blockType?: 'faq'
  collapsible?: boolean
  disableInnerContainer?: boolean
  id?: string
  items?: Array<{
    id?: string
    question?: string
    answer?: DefaultTypedEditorState
  }>
  layoutSettings?: BlockLayoutSettingsInput | null
  type?: 'single' | 'multiple'
  width?: 'content' | 'full'
}

export const FAQBlock: React.FC<FAQBlockProps> = (props) => {
  const { disableInnerContainer, id, items, type, collapsible, layoutSettings } = props

  if (!items || items.length === 0) {
    return null
  }

  const faqItems: ContentFAQItem[] = items
    .filter((item) => item.question && item.answer)
    .map((item) => ({
      id: typeof item.id === 'string' ? item.id : undefined,
      question: typeof item.question === 'string' ? item.question : '',
      answer: item.answer ? <RichText data={item.answer} enableGutter={false} /> : null,
    }))

  if (faqItems.length === 0) {
    return null
  }

  return (
    <BlockContentWrapper
      disableInnerContainer={disableInnerContainer}
      id={id ?? undefined}
      layoutSettings={layoutSettings}
    >
      <ContentFAQ items={faqItems} type={type} collapsible={collapsible} />
    </BlockContentWrapper>
  )
}
