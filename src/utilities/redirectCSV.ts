import type { Redirect } from '@/payload-types'

export const lowercaseRedirectLink = (value: string): string => value.trim().toLowerCase()

const validateLink = (value: string): string => {
  const link = lowercaseRedirectLink(value)
  if (!link) throw new Error('From and To links are required')
  if (/\s/.test(link)) throw new Error('Links cannot contain whitespace')
  let url: URL
  try {
    url =
      link.startsWith('/') && !link.startsWith('//')
        ? new URL(link, 'https://redirect.invalid')
        : new URL(link)
  } catch {
    throw new Error('Links must be site paths or full HTTP/HTTPS URLs')
  }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) {
    throw new Error('Links must be site paths or full HTTP/HTTPS URLs')
  }
  if (/https?:\/\//.test(url.pathname)) throw new Error('Link contains two joined URLs')
  return link
}

export const normalizeRedirectSource = (value: string): string => {
  const link = validateLink(value)
  const url = new URL(link, 'https://redirect.invalid')
  return `${url.pathname.replace(/\/+$/, '') || '/'}${url.search}${url.hash}`
}

export const normalizeRedirectTarget = (value: string): string => validateLink(value)

// Keep CSV parsing independent of browser APIs so imports and exports share the same rules.
const parseCSV = (input: string): string[][] => {
  const rows: string[][] = []
  let row: string[] = []
  let value = ''
  let quoted = false
  let closedQuote = false
  const text = input.replace(/^\uFEFF/, '')

  for (let index = 0; index < text.length; index += 1) {
    const character = text[index]
    if (character === '"') {
      if (quoted && text[index + 1] === '"') {
        value += '"'
        index += 1
      } else if (quoted) {
        quoted = false
        closedQuote = true
      } else if (value === '' && !closedQuote) {
        quoted = true
      } else {
        throw new Error('Invalid quote in CSV')
      }
    } else if (character === ',' && !quoted) {
      row.push(value)
      value = ''
      closedQuote = false
    } else if ((character === '\n' || character === '\r') && !quoted) {
      if (character === '\r' && text[index + 1] === '\n') index += 1
      rows.push([...row, value])
      row = []
      value = ''
      closedQuote = false
    } else {
      if (closedQuote) throw new Error('Unexpected text after CSV closing quote')
      value += character
    }
  }

  if (quoted) throw new Error('Unclosed quote in CSV')
  if (row.length || value || closedQuote) rows.push([...row, value])
  return rows
}

type RedirectCSVRow = {
  row: number
  data: Pick<Redirect, 'from' | 'to'>
}

export type RedirectCSVError = { row: number; error: string }

export const parseRedirectCSV = (input: string) => {
  const rows = parseCSV(input)
  const headers = rows.shift()?.map((header) => header.trim().toLowerCase())
  if (!headers || headers.length !== 2 || !headers.includes('from') || !headers.includes('to')) {
    throw new Error('Redirect CSV must have From and To columns')
  }
  const fromIndex = headers.indexOf('from')
  const toIndex = headers.indexOf('to')
  const redirects: RedirectCSVRow[] = []
  const errors: RedirectCSVError[] = []
  let skipped = 0

  rows.forEach((cells, index) => {
    const row = index + 2
    if (cells.every((cell) => !cell.trim())) {
      skipped += 1
      return
    }
    try {
      if (cells.length !== 2) throw new Error('Expected two columns: From and To')
      const from = normalizeRedirectSource(cells[fromIndex])
      const target = normalizeRedirectTarget(cells[toIndex])
      const sourceURL = new URL(lowercaseRedirectLink(cells[fromIndex]), 'https://redirect.invalid')
      const targetURL = new URL(target, sourceURL)
      if (sourceURL.origin === targetURL.origin && from === normalizeRedirectSource(target)) {
        throw new Error('Redirect points to its own source path')
      }
      redirects.push({
        row,
        data: {
          from,
          to: { type: 'custom', url: target },
        },
      })
    } catch (error) {
      errors.push({ row, error: error instanceof Error ? error.message : 'Invalid redirect' })
    }
  })

  return { redirects, errors, skipped }
}

export const redirectsToCSV = (
  redirects: Pick<Redirect, 'from' | 'to'>[],
  siteURL: string,
): string => {
  const absoluteLink = (value: string) => {
    const link = validateLink(value)
    return link.startsWith('/') ? new URL(link, siteURL).href.toLowerCase() : link
  }
  const escape = (value: string) => `"${value.replace(/"/g, '""')}"`
  const rows = redirects.map((redirect) => {
    const reference = redirect.to?.reference
    let target: string | null | undefined
    if (redirect.to?.type === 'reference') {
      const document = reference?.value
      if (document && typeof document === 'object' && document.slug) {
        target = `${reference?.relationTo === 'pages' ? '' : `/${reference?.relationTo}`}/${document.slug}`
      }
    } else {
      target = redirect.to?.url
    }
    if (!target) throw new Error(`Redirect ${redirect.from} has no exportable destination`)
    return [absoluteLink(normalizeRedirectSource(redirect.from)), absoluteLink(target)]
      .map(escape)
      .join(',')
  })
  return ['From,To', ...rows].join('\r\n') + '\r\n'
}
