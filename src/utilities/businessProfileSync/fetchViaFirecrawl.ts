import { createHash } from 'node:crypto'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

import { getBusinessProfileScrapeRequestDelayMsFromEnv } from './env'
import type { BusinessProfileFetchResult } from './types'

type FirecrawlResponse = {
  data?: {
    html?: string
    rawHtml?: string
  }
  error?: string
  success?: boolean
}

const DEFAULT_FIRECRAWL_TIMEOUT_MS = 60_000
const DEFAULT_FIRECRAWL_WAIT_FOR_MS = 0
const FIRECRAWL_CLIENT_TIMEOUT_BUFFER_MS = 10_000
const MAX_FIRECRAWL_TIMEOUT_MS = 15 * 60 * 1000
const MAX_FIRECRAWL_WAIT_FOR_MS = 60_000
const RAW_HTML_LOG_DIR = join(process.cwd(), 'docs', 'business-profile-firecrawl')

let nextScrapeRequestAt = 0
let scrapeRequestDelayQueue = Promise.resolve()

const getFirecrawlScrapeUrl = (): string | null => {
  const baseURL = process.env.FIRECRAWL_BASE_URL?.trim()
  if (!baseURL) return null

  return new URL('/v2/scrape', baseURL.endsWith('/') ? baseURL : `${baseURL}/`).toString()
}

const normalizeFirecrawlTimeoutMs = (value: unknown): number | undefined => {
  if (typeof value !== 'number' || !Number.isFinite(value)) return undefined

  return Math.max(5000, Math.min(MAX_FIRECRAWL_TIMEOUT_MS, Math.round(value)))
}

const getFirecrawlTimeoutMsFromEnv = (): number => {
  const raw = process.env.BUSINESS_PROFILE_FIRECRAWL_TIMEOUT_MS?.trim()
  if (!raw) return DEFAULT_FIRECRAWL_TIMEOUT_MS

  const ms = Number(raw)

  return normalizeFirecrawlTimeoutMs(ms) ?? DEFAULT_FIRECRAWL_TIMEOUT_MS
}

const normalizeFirecrawlWaitForMs = (value: unknown): number | undefined => {
  if (typeof value !== 'number' || !Number.isFinite(value)) return undefined

  return Math.max(0, Math.min(MAX_FIRECRAWL_WAIT_FOR_MS, Math.round(value)))
}

const getFirecrawlWaitForMsFromEnv = (): number => {
  const raw = process.env.BUSINESS_PROFILE_FIRECRAWL_WAIT_FOR_MS?.trim()
  if (!raw) return DEFAULT_FIRECRAWL_WAIT_FOR_MS

  return normalizeFirecrawlWaitForMs(Number(raw)) ?? DEFAULT_FIRECRAWL_WAIT_FOR_MS
}

const normalizeScrapeRequestDelayMs = (value: unknown): number | undefined => {
  if (typeof value !== 'number' || !Number.isFinite(value)) return undefined

  return Math.max(0, Math.round(value))
}

const sleep = (delayMs: number): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, delayMs)
  })

const waitForScrapeRequestSlot = async (delayMs: number): Promise<void> => {
  const previousQueue = scrapeRequestDelayQueue

  scrapeRequestDelayQueue = previousQueue.then(async () => {
    const waitMs = Math.max(0, nextScrapeRequestAt - Date.now())

    if (waitMs > 0) {
      await sleep(waitMs)
    }

    nextScrapeRequestAt = Date.now() + delayMs
  })

  return scrapeRequestDelayQueue
}

const getFirecrawlLogSlug = (url: string): string => {
  const hash = createHash('sha256').update(url).digest('hex').slice(0, 12)

  try {
    const parsed = new URL(url)
    const host = parsed.hostname.replace(/^www\./, '').replace(/[^a-z0-9]+/gi, '-')
    const path = parsed.pathname.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '')
    const name = [host, path].filter(Boolean).join('-').slice(0, 80)

    return `${name || 'firecrawl'}-${hash}`
  } catch {
    return `firecrawl-${hash}`
  }
}

const profileSignalPatterns = [
  /aria-label=["'][^"']*Address:/i,
  /aria-label=["'][^"']*Phone:/i,
  /aria-label=["'][^"']*Website:/i,
  /From the owner/i,
  /Updates from (?:customers|the owner)/i,
  /\bZXMsO\b/i,
  /\bjrtH8d\b/i,
  /Popular times at/i,
] as const

const scoreProfileContent = (value?: string): number => {
  if (!value) return 0
  return profileSignalPatterns.reduce(
    (count, pattern) => count + (pattern.test(value) ? 1 : 0),
    0,
  )
}

const pickBestFirecrawlHtml = (payload: FirecrawlResponse): {
  rawText: string | null
  source: 'html' | 'rawHtml' | 'none'
  htmlLength: number
  htmlScore: number
  rawHtmlLength: number
  rawHtmlScore: number
} => {
  const html = payload.data?.html
  const rawHtml = payload.data?.rawHtml
  const htmlScore = scoreProfileContent(html)
  const rawHtmlScore = scoreProfileContent(rawHtml)
  const htmlLength = html?.length ?? 0
  const rawHtmlLength = rawHtml?.length ?? 0

  if (!html && !rawHtml) {
    return {
      rawText: null,
      source: 'none',
      htmlLength,
      htmlScore,
      rawHtmlLength,
      rawHtmlScore,
    }
  }

  if (html && !rawHtml) {
    return {
      rawText: html,
      source: 'html',
      htmlLength,
      htmlScore,
      rawHtmlLength,
      rawHtmlScore,
    }
  }

  if (!html && rawHtml) {
    return {
      rawText: rawHtml,
      source: 'rawHtml',
      htmlLength,
      htmlScore,
      rawHtmlLength,
      rawHtmlScore,
    }
  }

  if (htmlScore > rawHtmlScore) {
    return {
      rawText: html ?? null,
      source: 'html',
      htmlLength,
      htmlScore,
      rawHtmlLength,
      rawHtmlScore,
    }
  }

  if (rawHtmlScore > htmlScore) {
    return {
      rawText: rawHtml ?? null,
      source: 'rawHtml',
      htmlLength,
      htmlScore,
      rawHtmlLength,
      rawHtmlScore,
    }
  }

  if (htmlLength >= rawHtmlLength) {
    return {
      rawText: html ?? null,
      source: 'html',
      htmlLength,
      htmlScore,
      rawHtmlLength,
      rawHtmlScore,
    }
  }

  return {
    rawText: rawHtml ?? null,
    source: 'rawHtml',
    htmlLength,
    htmlScore,
    rawHtmlLength,
    rawHtmlScore,
  }
}

const logFirecrawlRawHTML = async ({
  source,
  sourceMeta,
  rawText,
  url,
}: {
  source: 'html' | 'rawHtml'
  sourceMeta: {
    htmlLength: number
    htmlScore: number
    rawHtmlLength: number
    rawHtmlScore: number
  }
  rawText: string
  url: string
}): Promise<void> => {
  const slug = getFirecrawlLogSlug(url)
  const fetchedAt = new Date().toISOString()
  const metadata = {
    fetchedAt,
    htmlLength: sourceMeta.htmlLength,
    htmlScore: sourceMeta.htmlScore,
    rawHtmlLength: sourceMeta.rawHtmlLength,
    rawHtmlScore: sourceMeta.rawHtmlScore,
    sourceUrl: url,
    sourceVariant: source,
  }

  try {
    await mkdir(RAW_HTML_LOG_DIR, { recursive: true })
    await writeFile(join(RAW_HTML_LOG_DIR, `${slug}.html`), rawText)
    await writeFile(join(RAW_HTML_LOG_DIR, `${slug}.json`), `${JSON.stringify(metadata, null, 2)}\n`)
  } catch (err) {
    console.warn('Failed to log Firecrawl raw HTML', err)
  }
}

export const fetchViaFirecrawl = async (
  url: string,
  overrides?: {
    googleCookie?: string
    logRawHtml?: boolean
    requestDelayMs?: number
    timeoutMs?: number
    waitForMs?: number
    mobile?: boolean
  },
): Promise<BusinessProfileFetchResult> => {
  const scrapeURL = getFirecrawlScrapeUrl()
  const apiKey = process.env.FIRECRAWL_API_KEY?.trim()
  const googleCookie = overrides?.googleCookie ?? process.env.BUSINESS_PROFILE_GOOGLE_COOKIE?.trim()
  const timeout =
    normalizeFirecrawlTimeoutMs(overrides?.timeoutMs) ?? getFirecrawlTimeoutMsFromEnv()
  const requestDelay =
    normalizeScrapeRequestDelayMs(overrides?.requestDelayMs) ??
    getBusinessProfileScrapeRequestDelayMsFromEnv()
  const waitFor = normalizeFirecrawlWaitForMs(overrides?.waitForMs) ?? getFirecrawlWaitForMsFromEnv()

  if (!scrapeURL || !apiKey) {
    throw new Error('Firecrawl is not configured')
  }

  await waitForScrapeRequestSlot(requestDelay)

  const response = await fetch(scrapeURL, {
    body: JSON.stringify({
      formats: ['rawHtml'],
      headers: googleCookie ? { Cookie: googleCookie } : undefined,
      location: {
        country: 'US',
        languages: ['en-US'],
      },
      onlyMainContent: false,
      mobile: overrides?.mobile ?? false,
      storeInCache: false,
      timeout,
      url,
      waitFor,
    }),
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    method: 'POST',
    signal: AbortSignal.timeout(timeout + FIRECRAWL_CLIENT_TIMEOUT_BUFFER_MS),
  })

  if (!response.ok) {
    const responseText = await response.text()
    let error = ''

    try {
      const payload = JSON.parse(responseText) as { error?: unknown }
      error = typeof payload.error === 'string' ? payload.error : ''
    } catch {
      error = responseText.trim()
    }

    throw new Error(
      `Firecrawl request failed with HTTP ${response.status}${error ? `: ${error}` : ''}`,
    )
  }

  const payload = (await response.json()) as FirecrawlResponse
  const best = pickBestFirecrawlHtml(payload)
  const rawText = best.rawText

  if (!rawText) {
    throw new Error(payload.error || 'Firecrawl response did not include raw HTML')
  }

  const shouldLogRawHTML =
    overrides?.logRawHtml ?? process.env.BUSINESS_PROFILE_LOG_RAW_HTML === 'true'

  if (shouldLogRawHTML && best.source !== 'none') {
    await logFirecrawlRawHTML({
      rawText,
      source: best.source,
      sourceMeta: {
        htmlLength: best.htmlLength,
        htmlScore: best.htmlScore,
        rawHtmlLength: best.rawHtmlLength,
        rawHtmlScore: best.rawHtmlScore,
      },
      url,
    })
  }

  return {
    rawText,
    transport: 'firecrawl',
  }
}
