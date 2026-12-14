import type { ArchiveBlock as ArchiveBlockProps, Post } from '@/payload-types'

import configPromise from '@payload-config'
import { getPayload } from 'payload'
import React from 'react'

import { BlockContentWrapper } from '@/blocks/BlockContentWrapper'
import RichText from '@/components/RichText'

import { CollectionArchive } from '@/components/CollectionArchive'
import type { CardPostData } from '@/components/Card'
import type { BlockLayoutSettingsInput } from '@/utilities/blockPresentation'
import type { BlockAppearanceInput } from '@/utilities/resolveBlockAppearance'

type CollectionDoc = Post
type CollectionSlug = 'posts'

export const ArchiveBlock: React.FC<
  ArchiveBlockProps & {
    appearance?: BlockAppearanceInput | null
    disableInnerContainer?: boolean
    id?: string
    layoutSettings?: BlockLayoutSettingsInput | null
  }
> = async (props) => {
  const {
    disableInnerContainer,
    id,
    introContent,
    layoutSettings,
    limit: limitFromProps,
    populateBy,
    selectedDocs,
  } = props

  const limit = limitFromProps || 3

  let docs: CollectionDoc[] = []
  let collectionRelationTo: CollectionSlug = 'posts'

  if (populateBy === 'collection') {
    const payload = await getPayload({ config: configPromise })
    collectionRelationTo = 'posts'

    const fetchedDocs = await payload.find({
      collection: 'posts',
      depth: 1,
      limit,
    })

    docs = fetchedDocs.docs as CollectionDoc[]
  } else {
    if (selectedDocs?.length) {
      const filteredSelectedDocs = selectedDocs
        .map((doc) => {
          if (typeof doc.value === 'object') return doc.value
          return null
        })
        .filter((doc): doc is CollectionDoc => doc !== null)

      docs = filteredSelectedDocs

      // Extract relationTo from the first selected doc
      if (selectedDocs[0]?.relationTo) {
        collectionRelationTo = selectedDocs[0].relationTo as typeof collectionRelationTo
      }
    }
  }

  return (
    <BlockContentWrapper
      disableInnerContainer={disableInnerContainer}
      id={id ?? undefined}
      layoutSettings={layoutSettings}
    >
      {introContent && (
        <div className="container mb-16">
          <RichText className="ms-0 max-w-[48rem]" data={introContent} enableGutter={false} />
        </div>
      )}
      <CollectionArchive posts={docs as CardPostData[]} relationTo={collectionRelationTo} />
    </BlockContentWrapper>
  )
}
