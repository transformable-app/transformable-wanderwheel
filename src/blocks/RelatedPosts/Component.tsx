import clsx from 'clsx'
import React from 'react'
import RichText from '@/components/RichText'

import type { Post } from '@/payload-types'

import { BlockContentWrapper } from '@/blocks/BlockContentWrapper'
import { Card } from '../../components/Card'
import { DefaultTypedEditorState } from '@payloadcms/richtext-lexical'
import type { BlockLayoutSettingsInput } from '@/utilities/blockPresentation'
import type { BlockAppearanceInput } from '@/utilities/resolveBlockAppearance'

export type RelatedPostsProps = {
  appearance?: BlockAppearanceInput | null
  className?: string
  disableInnerContainer?: boolean
  docs?: Post[]
  introContent?: DefaultTypedEditorState
  layoutSettings?: BlockLayoutSettingsInput | null
}

export const RelatedPosts: React.FC<RelatedPostsProps> = (props) => {
  const { className, docs, introContent, disableInnerContainer, layoutSettings } = props

  return (
    <BlockContentWrapper
      className={clsx('lg:container', className)}
      disableInnerContainer={disableInnerContainer}
      layoutSettings={layoutSettings}
    >
      {introContent && <RichText data={introContent} enableGutter={false} />}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 md:gap-8 items-stretch">
        {docs?.map((doc, index) => {
          if (typeof doc === 'string') return null

          return <Card key={index} doc={doc} relationTo="posts" />
        })}
      </div>
    </BlockContentWrapper>
  )
}
