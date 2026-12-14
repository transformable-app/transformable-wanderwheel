export interface HeadingNode {
  level: number
  text: string
  children?: HeadingNode[]
}

export interface LinkInfo {
  url: string
  text: string
  isInternal: boolean
}

export interface HtmlAnalysisResult {
  titleTag: string
  titleLength: number
  metaDescription: string
  metaDescriptionLength: number
  keywords: string[]
  canonicalUrl: string
  robotsMeta: string
  indexable: boolean
  viewportMeta: boolean
  https: boolean
  headingStructure: HeadingNode[]
  h1Count: number
  imageCount: number
  imagesMissingAlt: number
  internalLinkCount: number
  externalLinkCount: number
  hasSchemaOrg: boolean
  schemaTypes: string[]
  ogTitle: string
  ogDescription: string
  ogImage: string
  ogUrl: string
  ogLocale: string
  twitterCard: string
  twitterTitle: string
  twitterDescription: string
  twitterImage: string
  pageSize: number
  wordCount: number
  links: LinkInfo[]
}

function extractTag(html: string, tagName: string, attribute?: string): string[] {
  const results: string[] = []
  const regex = new RegExp(
    `<${tagName}[^>]*${attribute ? `${attribute}=["']([^"']*)["'][^>]*>` : `>([^<]*)<`}`,
    'gi',
  )
  let match
  while ((match = regex.exec(html)) !== null) {
    results.push(match[1] || '')
  }
  return results
}

function extractMeta(html: string, name: string): string | null {
  const regex = new RegExp(
    `<meta[^>]*${name}=["']([^"']*)["'][^>]*content=["']([^"']*)["'][^>]*>|<meta[^>]*content=["']([^"']*)["'][^>]*${name}=["']([^"']*)["'][^>]*>`,
    'gi',
  )
  const match = regex.exec(html)
  if (!match) return null
  return match[2] || match[3] || ''
}

function extractMetaProperty(html: string, property: string): string | null {
  const regex = new RegExp(
    `<meta[^>]*property=["']${property}["'][^>]*content=["']([^"']*)["']`,
    'gi',
  )
  const match = regex.exec(html)
  return match ? match[1] : null
}

function extractMetaName(html: string, name: string): string | null {
  const regex = new RegExp(
    `<meta[^>]*name=["']${name}["'][^>]*content=["']([^"']*)["']`,
    'gi',
  )
  const match = regex.exec(html)
  return match ? match[1] : null
}

function extractLinkAttribute(html: string, rel: string, attribute: string): string | null {
  const regex = new RegExp(
    `<link[^>]*rel=["']${rel}["'][^>]*${attribute}=["']([^"']*)["']`,
    'gi',
  )
  const match = regex.exec(html)
  return match ? match[1] : null
}

function extractHeadings(html: string): HeadingNode[] {
  const results: HeadingNode[] = []
  const regex = /<(h[1-6])[^>]*>(.*?)<\/\1>/gi
  let match
  while ((match = regex.exec(html)) !== null) {
    const level = parseInt(match[1][1], 10)
    const text = match[2].replace(/<[^>]*>/g, '').trim()
    results.push({ level, text })
  }
  return results
}

function extractImages(html: string): { total: number; missingAlt: number } {
  const total = (html.match(/<img[^>]*>/gi) || []).length
  const withAlt = (html.match(/<img[^>]*alt=["'][^"']*["'][^>]*>/gi) || []).length
  const withAltEmpty = (html.match(/<img[^>]*alt=[""]["'][^>]*>/gi) || []).length
  return {
    total,
    missingAlt: total - withAlt - withAltEmpty,
  }
}

function extractSchemaTypes(html: string): string[] {
  const types: string[] = []
  const regex = /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi
  let match
  while ((match = regex.exec(html)) !== null) {
    try {
      const data = JSON.parse(match[1])
      extractSchemaTypesFromData(data, types)
    } catch {
      // Skip invalid JSON-LD
    }
  }
  return types
}

function extractSchemaTypesFromData(data: unknown, types: string[]): void {
  if (!data || typeof data !== 'object') return

  if (Array.isArray(data)) {
    data.forEach((item) => extractSchemaTypesFromData(item, types))
    return
  }

  const obj = data as Record<string, unknown>

  if (typeof obj['@type'] === 'string') {
    types.push(obj['@type'])
  } else if (Array.isArray(obj['@type'])) {
    obj['@type'].forEach((t: unknown) => {
      if (typeof t === 'string') types.push(t)
    })
  }

  Object.values(obj).forEach((val) => {
    if (val && typeof val === 'object') {
      extractSchemaTypesFromData(val, types)
    }
  })
}

function extractLinks(html: string, pageUrl: string): LinkInfo[] {
  const links: LinkInfo[] = []
  const regex = /<a[^>]*href=["']([^"']*)["'][^>]*>(.*?)<\/a>/gi
  let match
  const pageHostname = new URL(pageUrl).hostname

  while ((match = regex.exec(html)) !== null) {
    const href = match[1]
    if (!href || href.startsWith('#') || href.startsWith('javascript')) continue

    const text = match[2].replace(/<[^>]*>/g, '').trim()
    const isInternal = href.startsWith('/') || href.includes(pageHostname)

    links.push({ url: href, text, isInternal })
  }

  return links
}

export function analyzeHtml(
  rawHtml: string | null,
  markdown: string,
  firecrawlLinks: string[] | null,
  pageUrl: string,
  _baseUrl: string,
): HtmlAnalysisResult {
  if (!rawHtml) {
    return {
      titleTag: '',
      titleLength: 0,
      metaDescription: '',
      metaDescriptionLength: 0,
      keywords: [],
      canonicalUrl: '',
      robotsMeta: '',
      indexable: true,
      viewportMeta: false,
      https: pageUrl.startsWith('https://'),
      headingStructure: [],
      h1Count: 0,
      imageCount: 0,
      imagesMissingAlt: 0,
      internalLinkCount: 0,
      externalLinkCount: 0,
      hasSchemaOrg: false,
      schemaTypes: [],
      ogTitle: '',
      ogDescription: '',
      ogImage: '',
      ogUrl: '',
      ogLocale: '',
      twitterCard: '',
      twitterTitle: '',
      twitterDescription: '',
      twitterImage: '',
      pageSize: 0,
      wordCount: 0,
      links: [],
    }
  }

  const titleTag = extractTag(rawHtml, 'title')[0] || ''
  const metaDescription = extractMeta(rawHtml, 'description') || ''
  const keywordsRaw = extractMeta(rawHtml, 'keywords') || ''
  const keywords = keywordsRaw ? keywordsRaw.split(',').map((k) => k.trim()).filter(Boolean) : []
  const canonicalUrl = extractLinkAttribute(rawHtml, 'canonical', 'href') || ''
  const robotsMeta = extractMetaName(rawHtml, 'robots') || ''
  const robotsLower = robotsMeta.toLowerCase()
  const indexable = !robotsLower.includes('noindex')
  const viewportMeta = /<meta[^>]*name=["']viewport["']/i.test(rawHtml)
  const https = pageUrl.startsWith('https://')

  const headingStructure = extractHeadings(rawHtml)
  const h1Count = headingStructure.filter((h) => h.level === 1).length

  const images = extractImages(rawHtml)

  const links = extractLinks(rawHtml, pageUrl)
  const internalLinkCount = links.filter((l) => l.isInternal).length
  const externalLinkCount = links.filter((l) => !l.isInternal).length

  const hasSchemaOrg = /<script[^>]*type=["']application\/ld\+json["']/i.test(rawHtml)
  const schemaTypes = hasSchemaOrg ? extractSchemaTypes(rawHtml) : []

  const ogTitle = extractMetaProperty(rawHtml, 'og:title') || ''
  const ogDescription = extractMetaProperty(rawHtml, 'og:description') || ''
  const ogImage = extractMetaProperty(rawHtml, 'og:image') || ''
  const ogUrl = extractMetaProperty(rawHtml, 'og:url') || ''
  const ogLocale = extractMetaProperty(rawHtml, 'og:locale') || ''

  const twitterCard = extractMetaName(rawHtml, 'twitter:card') || ''
  const twitterTitle = extractMetaName(rawHtml, 'twitter:title') || ''
  const twitterDescription = extractMetaName(rawHtml, 'twitter:description') || ''
  const twitterImage = extractMetaName(rawHtml, 'twitter:image') || ''

  const pageSize = new TextEncoder().encode(rawHtml).length
  const wordCount = markdown.split(/\s+/).filter((w) => w.length > 0).length

  const firecrawlLinkSet = new Set(firecrawlLinks || [])
  const allExternalLinks = new Map<string, LinkInfo>()

  links.forEach((link) => {
    if (!link.isInternal) {
      allExternalLinks.set(link.url, link)
    }
  })

  firecrawlLinks?.forEach((url) => {
    if (!allExternalLinks.has(url)) {
      allExternalLinks.set(url, {
        url,
        text: '',
        isInternal: url.includes(new URL(pageUrl).hostname),
      })
    }
  })

  return {
    titleTag,
    titleLength: titleTag.length,
    metaDescription,
    metaDescriptionLength: metaDescription.length,
    keywords,
    canonicalUrl,
    robotsMeta,
    indexable,
    viewportMeta,
    https,
    headingStructure,
    h1Count,
    imageCount: images.total,
    imagesMissingAlt: Math.max(0, images.missingAlt),
    internalLinkCount,
    externalLinkCount,
    hasSchemaOrg,
    schemaTypes,
    ogTitle,
    ogDescription,
    ogImage,
    ogUrl,
    ogLocale,
    twitterCard,
    twitterTitle,
    twitterDescription,
    twitterImage,
    pageSize,
    wordCount,
    links: Array.from(allExternalLinks.values()),
  }
}
