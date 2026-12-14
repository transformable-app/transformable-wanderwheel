import React from 'react'
import type { DefaultTypedEditorState } from '@payloadcms/richtext-lexical'

import { BlockContentWrapper } from '@/blocks/BlockContentWrapper'
import { ContentQuote } from '@/components/Content/ContentQuote'
import RichText from '@/components/RichText'
import { getBlockVariant, type BlockLayoutSettingsInput, type BlockPresentationProps } from '@/utilities/blockPresentation'
import type { BlockAppearanceInput } from '@/utilities/resolveBlockAppearance'

type QuoteBlockProps = {
  appearance?: BlockAppearanceInput | null
  author?: string
  blockType?: 'quote'
  company?: string
  disableInnerContainer?: boolean
  id?: string
  image?: string | { url?: string }
  layoutSettings?: BlockLayoutSettingsInput | null
  quote?: DefaultTypedEditorState
  role?: string
  style?: 'default' | 'large' | 'minimal'
  width?: 'content' | 'full'
}

export const QuoteBlock: React.FC<QuoteBlockProps> = (props) => {
  const { disableInnerContainer, id, quote, author, role, company, image, layoutSettings } = props
  const style = getBlockVariant(props as BlockPresentationProps, 'default') as QuoteBlockProps['style']

  if (!quote) {
    return null
  }

  const imageUrl =
    typeof image === 'object' && image && 'url' in image ? (image.url as string) : undefined

  return (
    <BlockContentWrapper
      disableInnerContainer={disableInnerContainer}
      id={id ?? undefined}
      layoutSettings={layoutSettings}
    >
      <ContentQuote
        quote={<RichText data={quote} enableGutter={false} />}
        author={author}
        role={role}
        company={company}
        image={imageUrl}
        style={style}
      />
    </BlockContentWrapper>
  )
}

