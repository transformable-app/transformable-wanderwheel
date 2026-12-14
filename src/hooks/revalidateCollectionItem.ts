import type { CollectionAfterChangeHook, CollectionAfterDeleteHook, Payload } from 'payload'

import { revalidatePath, revalidateTag } from 'next/cache'

type PublicCollectionSlug = 'pages' | 'posts'

type RevalidatableDoc = {
  _status?: 'draft' | 'published' | null
  id: number | string
  slug?: string | null
}

type RevalidationConfig = {
  cacheKey: string
  getDetailPath: (doc: RevalidatableDoc) => string | undefined
  label: string
  paths: string[]
  tags: string[]
}

const sharedFrontendPaths = ['/', '/llms.txt', '/llms-full.txt']
const sharedFrontendTags = ['llms-txt', 'llms-full-txt']

const collectionConfigs: Record<PublicCollectionSlug, RevalidationConfig> = {
  pages: {
    cacheKey: 'pages',
    getDetailPath: (doc) => {
      if (!doc.slug) return undefined
      return doc.slug === 'home' ? '/' : `/${doc.slug}`
    },
    label: 'page',
    paths: ['/[slug]'],
    tags: ['pages-sitemap'],
  },
  posts: {
    cacheKey: 'posts',
    getDetailPath: (doc) => (doc.slug ? `/posts/${doc.slug}` : undefined),
    label: 'post',
    paths: ['/posts', '/posts/page/[pageNumber]', '/posts/[slug]'],
    tags: ['posts-sitemap'],
  },
}

const shouldRevalidate = (...docs: Array<RevalidatableDoc | undefined | null>): boolean =>
  docs.some((doc) => doc?._status === 'published')

const revalidateConfiguredPaths = ({
  config,
  docs,
  payload,
}: {
  config: RevalidationConfig
  docs: Array<RevalidatableDoc | undefined | null>
  payload: Payload
}) => {
  const paths = new Set<string>([...sharedFrontendPaths, ...config.paths])

  docs.forEach((doc) => {
    if (!doc) return

    const path = config.getDetailPath(doc)
    if (path) paths.add(path)
  })

  paths.forEach((path) => {
    payload.logger.info(`Revalidating ${config.label} frontend cache at path: ${path}`)
    revalidatePath(path, path.includes('[') ? 'page' : undefined)
  })

  const tags = new Set<string>([...sharedFrontendTags, ...config.tags])

  docs.forEach((doc) => {
    if (doc?.slug) tags.add(`${config.cacheKey}_${doc.slug}`)
  })

  tags.forEach((tag) => revalidateTag(tag, 'max'))
}

export const revalidateCollectionItem =
  <TDoc extends RevalidatableDoc>(
    collection: PublicCollectionSlug,
  ): CollectionAfterChangeHook<TDoc> =>
  ({ doc, previousDoc, req: { context, payload } }) => {
    const config = collectionConfigs[collection]

    if (!context.disableRevalidate && shouldRevalidate(doc, previousDoc)) {
      revalidateConfiguredPaths({
        config,
        docs: [doc, previousDoc],
        payload,
      })
    }

    return doc
  }

export const revalidateDeletedCollectionItem =
  <TDoc extends RevalidatableDoc>(
    collection: PublicCollectionSlug,
  ): CollectionAfterDeleteHook<TDoc> =>
  ({ doc, req: { context, payload } }) => {
    const config = collectionConfigs[collection]

    if (!context.disableRevalidate && shouldRevalidate(doc)) {
      revalidateConfiguredPaths({
        config,
        docs: [doc],
        payload,
      })
    }

    return doc
  }
