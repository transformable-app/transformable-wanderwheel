import React from 'react'

type ParsedTag = {
  attrs: Record<string, boolean | string>
  innerHTML?: string
  tagName: 'base' | 'link' | 'meta' | 'noscript' | 'script' | 'style' | 'title'
}

const ALLOWED_HEAD_TAGS = new Set<ParsedTag['tagName']>([
  'base',
  'link',
  'meta',
  'noscript',
  'script',
  'style',
  'title',
])

const ATTR_NAME_MAP: Record<string, string> = {
  as: 'as',
  async: 'async',
  charset: 'charSet',
  class: 'className',
  crossorigin: 'crossOrigin',
  defer: 'defer',
  disabled: 'disabled',
  fetchpriority: 'fetchPriority',
  for: 'htmlFor',
  hreflang: 'hrefLang',
  'http-equiv': 'httpEquiv',
  imagesizes: 'imageSizes',
  imagesrcset: 'imageSrcSet',
  integrity: 'integrity',
  media: 'media',
  name: 'name',
  nonce: 'nonce',
  referrerpolicy: 'referrerPolicy',
  rel: 'rel',
  sizes: 'sizes',
  title: 'title',
  type: 'type',
}

const TAG_PATTERN =
  /<(?<tag>meta|link|base|title|style|script|noscript)\b(?<attrs>[^>]*?)(?:\/>|>(?<content>[\s\S]*?)<\/\k<tag>\s*>)/gi
const ATTR_PATTERN =
  /([:@A-Za-z0-9_-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g

function normalizeAttrName(name: string): string {
  const lowerName = name.toLowerCase()

  if (lowerName.startsWith('data-') || lowerName.startsWith('aria-')) {
    return lowerName
  }

  return ATTR_NAME_MAP[lowerName] ?? lowerName
}

function parseAttrs(rawAttrs: string): Record<string, boolean | string> {
  const attrs: Record<string, boolean | string> = {}

  for (const match of rawAttrs.matchAll(ATTR_PATTERN)) {
    const [, rawName, doubleQuoted, singleQuoted, unquoted] = match
    if (!rawName) continue

    const name = normalizeAttrName(rawName)
    const value = doubleQuoted ?? singleQuoted ?? unquoted

    attrs[name] = value ?? true
  }

  return attrs
}

function parseHeadMarkup(markup: string): ParsedTag[] {
  const parsed: ParsedTag[] = []

  for (const match of markup.matchAll(TAG_PATTERN)) {
    const tagName = match.groups?.tag?.toLowerCase() as ParsedTag['tagName'] | undefined
    if (!tagName || !ALLOWED_HEAD_TAGS.has(tagName)) continue

    parsed.push({
      tagName,
      attrs: parseAttrs(match.groups?.attrs ?? ''),
      innerHTML: match.groups?.content?.trim() || undefined,
    })
  }

  return parsed
}

export function renderHeadMarkup(markup?: string | null): React.ReactNode {
  if (!markup) return null

  return parseHeadMarkup(markup).map(({ tagName, attrs, innerHTML }, index) => {
    const key = `${tagName}-${index}`

    if (tagName === 'script' || tagName === 'style' || tagName === 'noscript') {
      return React.createElement(tagName, {
        ...attrs,
        dangerouslySetInnerHTML: innerHTML ? { __html: innerHTML } : undefined,
        key,
      })
    }

    if (tagName === 'title') {
      return React.createElement(tagName, { ...attrs, key }, innerHTML ?? '')
    }

    return React.createElement(tagName, { ...attrs, key })
  })
}
