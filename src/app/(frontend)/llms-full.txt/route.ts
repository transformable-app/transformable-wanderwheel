import config from '@payload-config'
import { unstable_cache } from 'next/cache'
import { getPayload } from 'payload'

import { getServerSideURL } from '@/utilities/getURL'

const SITE_NAME = '3twenty9 CMS Starter'
const SITE_DESCRIPTION = 'Full public page and post content available on this site.'

const SKIPPED_KEYS = new Set([
  '_status',
  'appearance',
  'autoPlay',
  'autoplayDelay',
  'blockName',
  'blockType',
  'createdAt',
  'depth',
  'direction',
  'enableLink',
  'filename',
  'filesize',
  'focalX',
  'focalY',
  'format',
  'generateSlug',
  'height',
  'id',
  'indent',
  'mimeType',
  'newTab',
  'relationTo',
  'showNavigation',
  'size',
  'sizes',
  'thumbnailURL',
  'type',
  'updatedAt',
  'url',
  'version',
  'width',
])

const MEDIA_RELATION_KEYS = new Set(['backgroundImage', 'heroImage', 'image', 'logo', 'media', 'videoFile'])

type FullDocument = {
  body: string
  description?: string | null
  publishedAt?: string | null
  title: string
  updatedAt?: string | null
  url: string
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const normalizeWhitespace = (value: string): string => value.replace(/[ \t]+/g, ' ').trim()

const isObjectIDLike = (value: string): boolean => /^[a-f0-9]{24}$/i.test(value)

const escapeMarkdown = (value: string): string =>
  value.replace(/\\/g, '\\\\').replace(/#/g, '\\#').replace(/\[/g, '\\[').replace(/\]/g, '\\]')

const toAbsoluteURL = (value: string, siteURL: string): string => {
  if (/^https?:\/\//.test(value)) return value
  if (value.startsWith('/')) return `${siteURL}${value}`
  return value
}

const getInternalReferenceURL = (value: unknown, relationTo: unknown, siteURL: string): string | undefined => {
  if (!isRecord(value)) return undefined

  const slug = value.slug
  if (typeof slug !== 'string') return undefined

  if (relationTo === 'posts') return `${siteURL}/posts/${slug}`
  if (relationTo === 'pages') return slug === 'home' ? `${siteURL}/` : `${siteURL}/${slug}`

  return undefined
}

const getLinkURL = (value: Record<string, unknown>, siteURL: string): string | undefined => {
  if (typeof value.url === 'string') return toAbsoluteURL(value.url, siteURL)
  if (typeof value.linkUrl === 'string') return toAbsoluteURL(value.linkUrl, siteURL)

  const reference = value.reference
  if (!isRecord(reference)) return undefined

  if (typeof reference.value === 'string') return undefined

  return getInternalReferenceURL(reference.value, reference.relationTo, siteURL)
}

const isMediaRecord = (value: Record<string, unknown>): boolean =>
  typeof value.url === 'string' &&
  (typeof value.filename === 'string' ||
    typeof value.mimeType === 'string' ||
    typeof value.filesize === 'number' ||
    typeof value.alt === 'string')

const formatMediaLink = (value: Record<string, unknown>, siteURL: string): string | undefined => {
  const url = getLinkURL(value, siteURL)
  if (!url) return undefined

  const alt = value.alt
  const filename = value.filename
  const title = value.title
  const linkText =
    typeof alt === 'string' && alt.trim()
      ? alt
      : typeof filename === 'string' && filename.trim()
        ? filename
        : typeof title === 'string' && title.trim()
          ? title
          : url

  return `[${escapeMarkdown(linkText)}](${url})`
}

const flattenLexicalChildren = (children: unknown[], siteURL: string): string[] => {
  const parts: string[] = []

  children.forEach((child) => {
    if (!isRecord(child)) return

    const text = child.text
    if (typeof text === 'string') {
      parts.push(text)
      return
    }

    if (child.type === 'link') {
      const linkText = extractText(child.children, siteURL).join(' ')
      const url = getLinkURL(child.fields && isRecord(child.fields) ? child.fields : child, siteURL)

      if (linkText && url) {
        parts.push(`[${escapeMarkdown(linkText)}](${url})`)
      } else if (linkText) {
        parts.push(linkText)
      }
      return
    }

    if (Array.isArray(child.children)) {
      parts.push(...flattenLexicalChildren(child.children, siteURL))
    }
  })

  return parts
}

const extractText = (value: unknown, siteURL: string, parentKey?: string): string[] => {
  if (value == null) return []

  if (typeof value === 'string') {
    if (parentKey && MEDIA_RELATION_KEYS.has(parentKey)) return []
    if (parentKey && SKIPPED_KEYS.has(parentKey)) return []
    if (isObjectIDLike(value)) return []

    const text = normalizeWhitespace(value)
    return text ? [text] : []
  }

  if (typeof value === 'number' || typeof value === 'boolean') return []

  if (Array.isArray(value)) {
    return value.flatMap((item) => extractText(item, siteURL, parentKey))
  }

  if (!isRecord(value)) return []

  const title = value.title
  const alt = value.alt
  const label = value.label
  const name = value.name
  const platform = value.platform
  const url = getLinkURL(value, siteURL)

  if (isMediaRecord(value)) {
    const mediaLink = formatMediaLink(value, siteURL)
    return mediaLink ? [mediaLink] : []
  }

  if (typeof label === 'string' && url) {
    return [`[${escapeMarkdown(label)}](${url})`]
  }

  if (typeof platform === 'string' && url) {
    return [`[${escapeMarkdown(platform)}](${url})`]
  }

  if (url) {
    return [`[Link](${url})`]
  }

  if (typeof label === 'string') {
    return [
      label,
      ...Object.entries(value)
        .filter(([key]) => !SKIPPED_KEYS.has(key) && key !== 'label' && key !== 'name')
        .flatMap(([key, item]) => extractText(item, siteURL, key)),
    ]
  }

  if (typeof name === 'string' && parentKey === 'plans') {
    return [
      name,
      ...Object.entries(value)
        .filter(([key]) => !SKIPPED_KEYS.has(key) && key !== 'name')
        .flatMap(([key, item]) => extractText(item, siteURL, key)),
    ]
  }

  if (typeof title === 'string' && parentKey !== 'meta') {
    return [
      title,
      ...Object.entries(value)
        .filter(([key]) => !SKIPPED_KEYS.has(key))
        .flatMap(([key, item]) => extractText(item, siteURL, key)),
    ]
  }

  if (typeof alt === 'string') return [alt]

  const root = value.root
  if (isRecord(root) && Array.isArray(root.children)) {
    return root.children
      .map((child) => flattenLexicalChildren([child], siteURL).join(' '))
      .map(normalizeWhitespace)
      .filter(Boolean)
  }

  return Object.entries(value)
    .filter(([key]) => !SKIPPED_KEYS.has(key))
    .flatMap(([key, item]) => extractText(item, siteURL, key))
}

const uniqueLines = (values: string[]): string[] => {
  const seen = new Set<string>()

  return values.filter((value) => {
    const normalized = normalizeWhitespace(value)
    if (!normalized || seen.has(normalized)) return false

    seen.add(normalized)
    return true
  })
}

const formatDocument = ({ body, description, publishedAt, title, updatedAt, url }: FullDocument): string => {
  const lines = [`## ${escapeMarkdown(title)}`, '', `URL: ${url}`]

  if (description) lines.push(`Description: ${normalizeWhitespace(description)}`)
  if (publishedAt) lines.push(`Published: ${publishedAt.slice(0, 10)}`)
  if (updatedAt) lines.push(`Last updated: ${updatedAt.slice(0, 10)}`)

  lines.push('', body || 'No extracted body content is currently available.')

  return lines.join('\n')
}

const getLLMSFullText = unstable_cache(
  async () => {
    const payload = await getPayload({ config })
    const siteURL = getServerSideURL()

    const [pages, posts] = await Promise.all([
      payload.find({
        collection: 'pages',
        overrideAccess: false,
        draft: false,
        depth: 2,
        limit: 1000,
        pagination: false,
        where: {
          _status: {
            equals: 'published',
          },
        },
      }),
      payload.find({
        collection: 'posts',
        overrideAccess: false,
        draft: false,
        depth: 2,
        limit: 1000,
        pagination: false,
        where: {
          _status: {
            equals: 'published',
          },
        },
      }),
    ])

    const pageDocs = pages.docs
      .filter((page) => Boolean(page.slug))
      .map((page) =>
        formatDocument({
          body: uniqueLines(extractText({ hero: page.hero, layout: page.layout }, siteURL)).join('\n\n'),
          description: page.meta?.description,
          publishedAt: page.publishedAt,
          title: page.meta?.title || page.title,
          updatedAt: page.updatedAt,
          url: page.slug === 'home' ? `${siteURL}/` : `${siteURL}/${page.slug}`,
        }),
      )

    const postDocs = posts.docs
      .filter((post) => Boolean(post.slug))
      .map((post) =>
        formatDocument({
          body: uniqueLines(
            extractText(
              {
                content: post.content,
                layout: post.layout,
                populatedAuthors: post.populatedAuthors,
              },
              siteURL,
            ),
          ).join('\n\n'),
          description: post.meta?.description,
          publishedAt: post.publishedAt,
          title: post.meta?.title || post.title,
          updatedAt: post.updatedAt,
          url: `${siteURL}/posts/${post.slug}`,
        }),
      )

    return [
      `# ${SITE_NAME} Full Content`,
      '',
      `> ${SITE_DESCRIPTION}`,
      '',
      'This file is generated from published Payload CMS pages and posts only.',
      '',
      '# Pages',
      '',
      pageDocs.length ? pageDocs.join('\n\n---\n\n') : 'No published pages are currently available.',
      '',
      '# Posts',
      '',
      postDocs.length ? postDocs.join('\n\n---\n\n') : 'No published posts are currently available.',
      '',
    ].join('\n')
  },
  ['llms-full-txt'],
  {
    tags: ['llms-full-txt', 'pages-sitemap', 'posts-sitemap'],
  },
)

export async function GET() {
  const body = await getLLMSFullText()

  return new Response(body, {
    headers: {
      'Cache-Control': 'public, s-maxage=3600, stale-while-revalidate=86400',
      'Content-Type': 'text/plain; charset=utf-8',
    },
  })
}
