import type { Metadata } from 'next/types'
import type { IndexPage } from '@/payload-types'

import { CollectionArchive } from '@/components/CollectionArchive'
import { IndexPageHero } from '@/components/IndexPageHero'
import { PageRange } from '@/components/PageRange'
import { Pagination } from '@/components/Pagination'
import { generatePageMetadata } from '@/utilities/generatePageMetadata'
import { getCachedGlobal } from '@/utilities/getGlobals'
import configPromise from '@payload-config'
import { getPayload } from 'payload'
import React from 'react'
import PageClient from './page.client'
import { notFound } from 'next/navigation'
import {
  shouldSkipDockerStaticGeneration,
  skipDockerStaticGeneration,
} from '@/utilities/skipDockerStaticGeneration'

export const revalidate = 600

type Args = {
  params: Promise<{
    pageNumber: string
  }>
}

export default async function Page({ params: paramsPromise }: Args) {
  await skipDockerStaticGeneration()

  const { pageNumber } = await paramsPromise
  const payload = await getPayload({ config: configPromise })
  const getIndexPages = getCachedGlobal('index-pages', 2)
  const indexPages = (await getIndexPages()) as IndexPage | null

  const sanitizedPageNumber = Number(pageNumber)

  if (!Number.isInteger(sanitizedPageNumber)) notFound()

  const posts = await payload.find({
    collection: 'posts',
    depth: 1,
    limit: 12,
    page: sanitizedPageNumber,
    overrideAccess: false,
  })

  const pageTitle = indexPages?.postsTitle || 'Posts'

  return (
    <div className="pt-24 pb-24">
      <PageClient />
      <IndexPageHero hero={indexPages?.postsHero} pageTitle={pageTitle} />

      <div className="container mb-8">
        <PageRange
          collection="posts"
          currentPage={posts.page}
          limit={12}
          totalDocs={posts.totalDocs}
        />
      </div>

      <CollectionArchive posts={posts.docs} relationTo="posts" />

      <div className="container">
        {posts?.page && posts?.totalPages > 1 && (
          <Pagination page={posts.page} totalPages={posts.totalPages} />
        )}
      </div>
    </div>
  )
}

export async function generateMetadata({ params: paramsPromise }: Args): Promise<Metadata> {
  const { pageNumber } = await paramsPromise
  return generatePageMetadata({
    path: `/posts/page/${pageNumber || ''}`,
    title: `Posts Page ${pageNumber || ''}`,
  })
}

export async function generateStaticParams() {
  if (shouldSkipDockerStaticGeneration) return []

  const payload = await getPayload({ config: configPromise })
  const { totalDocs } = await payload.count({
    collection: 'posts',
    overrideAccess: false,
  })

  const totalPages = Math.ceil(totalDocs / 10)

  const pages: { pageNumber: string }[] = []

  for (let i = 1; i <= totalPages; i++) {
    pages.push({ pageNumber: String(i) })
  }

  return pages
}
