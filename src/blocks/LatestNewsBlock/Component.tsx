import configPromise from '@payload-config'
import { CMSLink } from '@/components/Link'
import { CircleArrowRight } from 'lucide-react'
import Link from 'next/link'
import { getPayload } from 'payload'
import React from 'react'

import { Media } from '@/components/Media'
import type { Media as MediaType, Post } from '@/payload-types'
import { getMediaByID } from '@/utilities/getMediaByID'
import { getPublishedStatusWhere } from '@/utilities/publishedStatus'

type LatestNewsBlockProps = {
  backgroundImage?: MediaType | string | null
  blockType?: 'latestNews'
  ctaLink?: React.ComponentProps<typeof CMSLink> | null
  description?: string | null
  emptyMessage?: string | null
  eyebrow?: string | null
  id?: string
  limit?: number | null
  title?: string | null
}

const formatPublishedDate = (value?: string | null) => {
  if (!value) return null

  const date = new Date(value)

  if (Number.isNaN(date.getTime())) return null

  const parts = new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).formatToParts(date)

  const day = parts.find((part) => part.type === 'day')?.value
  const month = parts.find((part) => part.type === 'month')?.value
  const year = parts.find((part) => part.type === 'year')?.value

  if (!day || !month || !year) return null

  return `${day} ${month}, ${year}`
}

const resolveBackgroundMedia = async (
  backgroundImage: string | MediaType | null | undefined,
): Promise<MediaType | null> => {
  if (!backgroundImage) return null

  if (typeof backgroundImage === 'object') {
    if (backgroundImage.url) return backgroundImage

    if (backgroundImage.id) {
      return await getMediaByID(backgroundImage.id)
    }

    return null
  }

  return await getMediaByID(backgroundImage)
}

const getPostSummary = (post: Post) => {
  const description = post.meta?.description?.trim()

  if (description) return description

  return 'Read the full story for more details.'
}

const getPostImage = (post: Post) => {
  if (post.heroImage && typeof post.heroImage === 'object') return post.heroImage
  if (post.meta?.image && typeof post.meta.image === 'object') return post.meta.image

  return null
}

const StoryImage: React.FC<{
  image: MediaType | null
  priority?: boolean
}> = ({ image, priority }) => {
  if (!image) return null

  return (
    <Media
      fill
      imgClassName="object-cover object-center"
      pictureClassName="absolute inset-0"
      priority={priority}
      resource={image}
      size="(max-width: 1024px) 100vw, 40vw"
    />
  )
}

export const LatestNewsBlock: React.FC<LatestNewsBlockProps> = async ({
  backgroundImage,
  ctaLink,
  description,
  emptyMessage,
  eyebrow,
  id,
  limit,
  title,
}) => {
  const payload = await getPayload({ config: configPromise })
  const postLimit = typeof limit === 'number' && limit >= 4 ? Math.min(limit, 7) : 7
  const backgroundMedia = await resolveBackgroundMedia(backgroundImage)

  const postsResult = await payload.find({
    collection: 'posts',
    depth: 1,
    draft: false,
    limit: postLimit,
    overrideAccess: false,
    pagination: false,
    sort: '-publishedAt',
    where: getPublishedStatusWhere(),
  })

  const posts = postsResult.docs as Post[]
  const featuredPost = posts[0]
  const secondaryPosts = posts.slice(1, 3)
  const listPosts = posts.slice(3, 7)

  return (
    <section
      className="relative isolate overflow-hidden py-20 md:py-24 lg:py-28"
      id={id ? `block-${id}` : undefined}
    >
      {backgroundMedia && (
        <div className="absolute inset-0 -z-20">
          <Media
            fill
            imgClassName="object-cover object-center"
            pictureClassName="absolute inset-0"
            resource={backgroundMedia}
            size="100vw"
          />
        </div>
      )}

      <div className="container">
        <div className="mx-auto max-w-[44rem] text-center text-white">
          {eyebrow ? (
            <p className="font-[family:var(--font-barlow)] text-sm font-bold uppercase tracking-[0.2em] text-white/80">
              {eyebrow}
            </p>
          ) : null}
          {title ? (
            <h2 className="mt-5 font-[family:var(--font-domine)] text-4xl font-semibold leading-none text-white md:text-6xl">
              {title}
            </h2>
          ) : null}
          {description ? (
            <p className="mx-auto mt-7 max-w-[38rem] font-[family:var(--font-barlow)] text-lg leading-[1.65] text-white/80">
              {description}
            </p>
          ) : null}
        </div>

        {featuredPost ? (
          <div className="mt-14 grid gap-8 xl:grid-cols-[minmax(0,1.45fr)_minmax(18rem,0.85fr)_minmax(20rem,1.05fr)]">
            <article className="overflow-hidden rounded-bl-[2.5rem] rounded-br-none rounded-tl-none rounded-tr-[2.5rem] bg-white shadow-[0_28px_80px_rgba(7,14,8,0.22)]">
              <Link
                className="group block h-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#f6a400] focus-visible:ring-offset-4 focus-visible:ring-offset-[#223325]"
                href={featuredPost.slug ? `/posts/${featuredPost.slug}` : '#'}
              >
                {getPostImage(featuredPost) ? (
                  <div className="relative aspect-[1.05/0.88] overflow-hidden rounded-bl-[2.5rem] rounded-br-none rounded-tl-none rounded-tr-[2.5rem]">
                    <StoryImage image={getPostImage(featuredPost)} priority />
                  </div>
                ) : null}
                <div className="px-8 pb-9 pt-7 md:px-9">
                  {formatPublishedDate(featuredPost.publishedAt) ? (
                    <p className="font-[family:var(--font-barlow)] text-sm font-medium text-[#b7b7b1]">
                      {formatPublishedDate(featuredPost.publishedAt)}
                    </p>
                  ) : null}
                  <h3 className="mt-6 font-[family:var(--font-domine)] text-[2.2rem] font-semibold leading-[1.04] text-[#181612]">
                    {featuredPost.title}
                  </h3>
                  <p className="mt-6 line-clamp-4 font-[family:var(--font-barlow)] text-lg leading-[1.7] text-[#7a7a74]">
                    {getPostSummary(featuredPost)}
                  </p>
                  <div className="mt-8 inline-flex rounded-br-full rounded-tr-full rounded-bl-full rounded-tl-none border border-[#f1a200] bg-[#f1a200] px-7 py-3 font-[family:var(--font-barlow)] text-sm font-bold uppercase tracking-[0.04em] text-[#fffaf0] transition-transform duration-300 group-hover:translate-x-1">
                    <span className="inline-flex items-center gap-3">
                      <CircleArrowRight aria-hidden className="h-5 w-5" strokeWidth={1.75} />
                      <span>Read More</span>
                    </span>
                  </div>
                </div>
              </Link>
            </article>

            <div className="grid gap-8 sm:grid-cols-2 xl:grid-cols-1">
              {secondaryPosts.map((post, index) => (
                <article
                  className="overflow-hidden rounded-bl-[2.25rem] rounded-br-none rounded-tl-none rounded-tr-[2.25rem] bg-white shadow-[0_24px_60px_rgba(7,14,8,0.2)]"
                  key={post.id ?? index}
                >
                  <Link
                    className="group block h-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#f6a400] focus-visible:ring-offset-4 focus-visible:ring-offset-[#223325]"
                    href={post.slug ? `/posts/${post.slug}` : '#'}
                  >
                    {getPostImage(post) ? (
                      <div className="relative aspect-[1.05/0.78] overflow-hidden rounded-bl-[2.25rem] rounded-br-none rounded-tl-none rounded-tr-[2.25rem]">
                        <StoryImage image={getPostImage(post)} />
                      </div>
                    ) : null}
                    <div className="px-7 pb-8 pt-6">
                      {formatPublishedDate(post.publishedAt) ? (
                        <p className="font-[family:var(--font-barlow)] text-sm font-medium text-[#b7b7b1]">
                          {formatPublishedDate(post.publishedAt)}
                        </p>
                      ) : null}
                      <h3 className="mt-5 line-clamp-3 font-[family:var(--font-domine)] text-[2rem] font-semibold leading-[1.08] text-[#181612] transition-colors duration-300 group-hover:text-[#6e4d16]">
                        {post.title}
                      </h3>
                    </div>
                  </Link>
                </article>
              ))}
            </div>

            <div className="rounded-bl-[2.5rem] rounded-br-none rounded-tl-none rounded-tr-[2.5rem] bg-white px-8 py-10 shadow-[0_28px_80px_rgba(7,14,8,0.22)] md:px-10">
              {listPosts.length > 0 ? (
                <div className="space-y-8">
                  {listPosts.map((post, index) => (
                    <div key={post.id ?? index}>
                      {formatPublishedDate(post.publishedAt) ? (
                        <p className="font-[family:var(--font-barlow)] text-sm font-medium text-[#b7b7b1]">
                          {formatPublishedDate(post.publishedAt)}
                        </p>
                      ) : null}
                      <Link
                        className="mt-3 block font-[family:var(--font-domine)] text-[2rem] font-semibold leading-[1.08] text-[#181612] transition-colors duration-300 hover:text-[#6e4d16] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#f6a400] focus-visible:ring-offset-4"
                        href={post.slug ? `/posts/${post.slug}` : '#'}
                      >
                        <span className="line-clamp-3">{post.title}</span>
                      </Link>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="font-[family:var(--font-barlow)] text-lg leading-[1.65] text-[#5f5f59]">
                  {emptyMessage || 'No recent news is available right now. Please check back soon.'}
                </p>
              )}
            </div>
          </div>
        ) : (
          <div className="mx-auto mt-14 max-w-[42rem] rounded-bl-[2.5rem] rounded-br-none rounded-tl-none rounded-tr-[2.5rem] bg-white px-8 py-12 text-center shadow-[0_28px_80px_rgba(7,14,8,0.22)]">
            <p className="font-[family:var(--font-barlow)] text-lg leading-[1.65] text-[#5f5f59]">
              {emptyMessage || 'No recent news is available right now. Please check back soon.'}
            </p>
          </div>
        )}

        {ctaLink?.label ? (
          <div className="mt-10 flex justify-center">
            <CMSLink
              {...ctaLink}
              appearance="inline"
              label={undefined}
              className="inline-flex items-center gap-3 rounded-bl-full rounded-br-full rounded-tl-none rounded-tr-full border border-[#f1a200] bg-[#f1a200] px-7 py-3 font-[family:var(--font-barlow)] text-sm font-bold uppercase tracking-[0.04em] text-[#fffaf0] transition-transform duration-300 hover:translate-x-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#f6a400] focus-visible:ring-offset-4"
            >
              <CircleArrowRight aria-hidden className="h-5 w-5" strokeWidth={1.75} />
              <span>{ctaLink.label}</span>
            </CMSLink>
          </div>
        ) : null}
      </div>
    </section>
  )
}
