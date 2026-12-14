import type { Metadata } from 'next/types'

import type { Media } from '@/payload-types'
import configPromise from '@payload-config'
import { getPayload } from 'payload'
import NextImage from 'next/image'
import Link from 'next/link'
import React from 'react'
import { Search } from '@/search/Component'
import { generatePageMetadata } from '@/utilities/generatePageMetadata'
import { getMediaUrl } from '@/utilities/getMediaUrl'
import { cn } from '@/utilities/ui'
import PageClient from './page.client'
import { skipDockerStaticGeneration } from '@/utilities/skipDockerStaticGeneration'

type Args = {
  searchParams: Promise<{
    q: string
  }>
}

type RelationTo = 'posts'

type SearchCardData = {
  relationTo: RelationTo
  slug: string
  title?: string
  description?: string
  imageUrl?: string
  imageAlt?: string
}

const validRelationTo: RelationTo[] = ['posts']

function getRelationTo(searchDoc: Record<string, unknown>): RelationTo {
  const doc = searchDoc.doc
  let relationTo: string | undefined

  if (doc && typeof doc === 'object' && 'relationTo' in doc) {
    relationTo = (doc as { relationTo?: string }).relationTo
  } else {
    relationTo = (searchDoc['doc.relationTo'] as string | undefined) ?? undefined
  }

  if (relationTo && validRelationTo.includes(relationTo as RelationTo)) {
    return relationTo as RelationTo
  }

  return 'posts'
}

function getImageData(
  image: unknown,
  fallbackAlt: string,
): { imageUrl?: string; imageAlt?: string } {
  if (!image || typeof image !== 'object') {
    return {}
  }

  const media = image as Media

  if (typeof media.url !== 'string') {
    return {}
  }

  return {
    imageUrl: getMediaUrl(media.url, media.updatedAt),
    imageAlt: typeof media.alt === 'string' ? media.alt : fallbackAlt,
  }
}

export default async function Page({ searchParams: searchParamsPromise }: Args) {
  await skipDockerStaticGeneration()

  const { q: query } = await searchParamsPromise
  const payload = await getPayload({ config: configPromise })

  const searchResults = await payload.find({
    collection: 'search',
    depth: 1,
    limit: 12,
    pagination: false,
    ...(query
      ? {
          where: {
            or: [
              {
                title: {
                  like: query,
                },
              },
              {
                'meta.description': {
                  like: query,
                },
              },
              {
                'meta.title': {
                  like: query,
                },
              },
              {
                slug: {
                  like: query,
                },
              },
            ],
          },
        }
      : {}),
  })

  const cards: SearchCardData[] = searchResults.docs.map((result) => {
    const relationTo = getRelationTo(result as unknown as Record<string, unknown>)
    const title = result.title || undefined
    const slug = result.slug || ''
    const description = result.meta?.description || undefined

    const imageData = getImageData(result.meta?.image, title || 'Search result image')

    return {
      relationTo,
      slug,
      title,
      description,
      imageUrl: imageData.imageUrl,
      imageAlt: imageData.imageAlt,
    }
  })

  return (
    <div className="pt-24 pb-24">
      <PageClient />
      <div className="container mb-16">
        <div className="prose dark:prose-invert max-w-none text-center">
          <h1 className="index-page-title mb-8 lg:mb-16">Search</h1>

          <div className="max-w-[50rem] mx-auto">
            <Search />
          </div>
        </div>
      </div>

      {searchResults.totalDocs > 0 ? (
        <div className="container">
          <div className="grid grid-cols-4 sm:grid-cols-8 lg:grid-cols-12 auto-rows-fr gap-y-12 gap-x-4 lg:gap-x-8">
            {cards.map((card, index) => {
              const href = `/${card.relationTo}/${card.slug}`

              return (
                <article className="col-span-4 group h-full" key={`${card.slug}-${index}`}>
                  <Link href={href} className="flex h-full flex-col">
                    <div className="relative w-full aspect-[4/3] overflow-hidden bg-muted rounded-t-2xl">
                      {card.imageUrl ? (
                        <div
                          className={cn(
                            'absolute inset-0 transition-opacity duration-300',
                            'opacity-75 group-hover:opacity-100',
                          )}
                        >
                          <div className="relative h-full w-full">
                            <NextImage
                              src={card.imageUrl}
                              alt={card.imageAlt || card.title || 'Search result'}
                              fill
                              className="object-cover"
                              sizes="(max-width: 768px) 100vw, 33vw"
                            />
                          </div>
                        </div>
                      ) : (
                        <div className="absolute inset-0 bg-muted-foreground/10" />
                      )}

                      <span
                        className="absolute top-3 right-3 w-10 h-10 rounded-full bg-[hsl(var(--block-accent))] text-[hsl(var(--block-accent-foreground))] flex items-center justify-center shadow-md transition-transform duration-200 group-hover:scale-105"
                        aria-hidden
                      >
                        <svg
                          width="18"
                          height="18"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        >
                          <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
                          <polyline points="15 3 21 3 21 9" />
                          <line x1="10" y1="14" x2="21" y2="3" />
                        </svg>
                      </span>
                    </div>

                    <div
                      className={cn(
                        'flex flex-1 flex-col border-2 border-[hsl(var(--block-border)/0.3)] bg-[hsl(var(--block-surface))] p-6 text-[hsl(var(--block-surface-foreground))]',
                        'transition-colors duration-200 group-hover:border-[hsl(var(--block-accent)/0.6)]',
                      )}
                    >
                      {card.title && (
                        <h3 className="text-lg font-bold uppercase tracking-wide text-[hsl(var(--block-accent))] mb-2">
                          {card.title}
                        </h3>
                      )}

                      {card.description && (
                        <p className="text-sm text-foreground leading-relaxed line-clamp-3">
                          {card.description.replace(/\s/g, ' ')}
                        </p>
                      )}
                    </div>
                  </Link>
                </article>
              )
            })}
          </div>
        </div>
      ) : (
        <div className="container">No results found.</div>
      )}
    </div>
  )
}

export async function generateMetadata(): Promise<Metadata> {
  return generatePageMetadata({
    path: '/search',
    title: 'Search',
  })
}
