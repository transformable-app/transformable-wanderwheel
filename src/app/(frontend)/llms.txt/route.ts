import config from '@payload-config'
import { unstable_cache } from 'next/cache'
import { getPayload } from 'payload'

import { getServerSideURL } from '@/utilities/getURL'

const SITE_NAME = '3twenty9 CMS Starter'
const SITE_DESCRIPTION = 'Public pages and posts available on this site.'

type LLMSEntry = {
  description?: string | null
  title: string
  updatedAt?: string | null
  url: string
}

const escapeMarkdown = (value: string): string =>
  value.replace(/\\/g, '\\\\').replace(/\[/g, '\\[').replace(/\]/g, '\\]')

const normalizeDescription = (value?: string | null): string | undefined => {
  if (!value) return undefined

  const description = value.replace(/\s+/g, ' ').trim()
  return description || undefined
}

const formatEntry = ({ description, title, updatedAt, url }: LLMSEntry): string => {
  const normalizedDescription = normalizeDescription(description)
  const metadata = updatedAt ? ` Last updated ${updatedAt.slice(0, 10)}.` : ''
  const suffix = normalizedDescription ? `: ${normalizedDescription}${metadata}` : metadata

  return `- [${escapeMarkdown(title)}](${url})${suffix}`
}

const getLLMSText = unstable_cache(
  async () => {
    const payload = await getPayload({ config })
    const siteURL = getServerSideURL()

    const [pages, posts] = await Promise.all([
      payload.find({
        collection: 'pages',
        overrideAccess: false,
        draft: false,
        depth: 0,
        limit: 1000,
        pagination: false,
        where: {
          _status: {
            equals: 'published',
          },
        },
        select: {
          meta: true,
          slug: true,
          title: true,
          updatedAt: true,
        },
      }),
      payload.find({
        collection: 'posts',
        overrideAccess: false,
        draft: false,
        depth: 0,
        limit: 1000,
        pagination: false,
        where: {
          _status: {
            equals: 'published',
          },
        },
        select: {
          meta: true,
          slug: true,
          title: true,
          updatedAt: true,
        },
      }),
    ])

    const pageEntries = pages.docs
      .filter((page) => Boolean(page.slug))
      .map((page) =>
        formatEntry({
          description: page.meta?.description,
          title: page.title,
          updatedAt: page.updatedAt,
          url: page.slug === 'home' ? `${siteURL}/` : `${siteURL}/${page.slug}`,
        }),
      )

    const postEntries = posts.docs
      .filter((post) => Boolean(post.slug))
      .map((post) =>
        formatEntry({
          description: post.meta?.description,
          title: post.title,
          updatedAt: post.updatedAt,
          url: `${siteURL}/posts/${post.slug}`,
        }),
      )

    return [
      `# ${SITE_NAME}`,
      '',
      `> ${SITE_DESCRIPTION}`,
      '',
      '## Pages',
      pageEntries.length ? pageEntries.join('\n') : '- No published pages are currently available.',
      '',
      '## Posts',
      postEntries.length ? postEntries.join('\n') : '- No published posts are currently available.',
      '',
      '## Optional',
      `- [Search](${siteURL}/search): Search public site content.`,
      '',
    ].join('\n')
  },
  ['llms-txt'],
  {
    tags: ['llms-txt', 'pages-sitemap', 'posts-sitemap'],
  },
)

export async function GET() {
  const body = await getLLMSText()

  return new Response(body, {
    headers: {
      'Cache-Control': 'public, s-maxage=3600, stale-while-revalidate=86400',
      'Content-Type': 'text/plain; charset=utf-8',
    },
  })
}
