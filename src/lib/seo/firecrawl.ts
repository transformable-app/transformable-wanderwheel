export interface FirecrawlConfig {
  url: string
  apiKey?: string
  maxAge?: number
  waitFor?: number
  screenshotEnabled?: boolean
}

export interface FirecrawlScrapeResult {
  markdown: string
  html: string | null
  rawHtml: string | null
  links: string[] | null
  screenshot: string | null
  screenshotError?: string | null
  metadata: {
    title: string | string[]
    description: string | string[]
    language: string | string[] | null
    sourceURL: string
    url: string
    keywords: string | string[]
    statusCode: number
    contentType: string
    error: string | null
  }
}

export interface FirecrawlCrawlResult {
  success: boolean
  id: string
  url: string
}

type FirecrawlSitemapMode = 'include' | 'skip'

type FirecrawlCrawlStatus = {
  data?: { metadata?: { sourceURL?: string; url?: string } }[]
  error?: string
  next?: string | null
  pages?: { url?: string }[]
  status?: string
}

const getFetchFailureDetail = (error: unknown): string => {
  if (!(error instanceof Error)) return String(error)

  const cause = error.cause
  if (cause && typeof cause === 'object') {
    const networkCause = cause as { code?: unknown; message?: unknown }
    const detail = [networkCause.code, networkCause.message]
      .filter((value): value is string => typeof value === 'string' && value.length > 0)
      .join(': ')

    if (detail) return detail
  }

  return error.message
}

const fetchFirecrawl = async (
  url: string | URL,
  init: RequestInit,
  operation: string,
): Promise<Response> => {
  const endpoint = url.toString()

  try {
    return await fetch(endpoint, init)
  } catch (error) {
    throw new Error(
      `Firecrawl ${operation} could not reach ${endpoint}: ${getFetchFailureDetail(error)}`,
      { cause: error },
    )
  }
}

const extractCrawlUrls = (statusData: FirecrawlCrawlStatus): string[] => {
  const pageUrls =
    statusData.pages?.map((page) => page.url).filter((url): url is string => Boolean(url)) ?? []

  if (pageUrls.length > 0) {
    return pageUrls
  }

  return (
    statusData.data
      ?.map((item) => item.metadata?.url || item.metadata?.sourceURL)
      .filter((url): url is string => Boolean(url)) ?? []
  )
}

const fetchCrawlStatus = async ({
  firecrawlApiKey,
  statusUrl,
}: {
  firecrawlApiKey?: string
  statusUrl: string
}): Promise<FirecrawlCrawlStatus> => {
  const statusResponse = await fetchFirecrawl(
    statusUrl,
    {
      method: 'GET',
      headers: firecrawlApiKey ? { Authorization: `Bearer ${firecrawlApiKey}` } : {},
      signal: AbortSignal.timeout(120000),
    },
    'crawl status endpoint',
  )

  if (!statusResponse.ok) {
    throw new Error(`Crawl status check failed: ${statusResponse.status}`)
  }

  return statusResponse.json()
}

const collectCompletedCrawlUrls = async ({
  firecrawlApiKey,
  initialStatusData,
}: {
  firecrawlApiKey?: string
  initialStatusData: FirecrawlCrawlStatus
}): Promise<string[]> => {
  const urls = new Set(extractCrawlUrls(initialStatusData))
  let nextUrl = initialStatusData.next

  while (nextUrl) {
    const nextStatusData = await fetchCrawlStatus({
      firecrawlApiKey,
      statusUrl: nextUrl,
    })

    for (const url of extractCrawlUrls(nextStatusData)) {
      urls.add(url)
    }

    nextUrl = nextStatusData.next ?? undefined
  }

  return [...urls]
}

const waitForCrawlResults = async ({
  crawlId,
  firecrawlApiKey,
  firecrawlUrl,
  maxAttempts = 60,
}: {
  crawlId: string
  firecrawlApiKey?: string
  firecrawlUrl: string
  maxAttempts?: number
}): Promise<string[]> => {
  let attempts = 0
  const statusUrl = new URL(`${firecrawlUrl}/v2/crawl/${crawlId}`).href

  while (attempts < maxAttempts) {
    await new Promise((resolve) => setTimeout(resolve, 2000))

    const statusData = await fetchCrawlStatus({
      firecrawlApiKey,
      statusUrl,
    })

    if (statusData.status === 'completed') {
      return collectCompletedCrawlUrls({
        firecrawlApiKey,
        initialStatusData: statusData,
      })
    }

    if (statusData.status === 'failed') {
      throw new Error(`Firecrawl crawl failed: ${statusData.error || 'Unknown error'}`)
    }

    attempts++
  }

  return []
}

const startCrawl = async (
  baseUrl: string,
  config: {
    firecrawlUrl: string
    firecrawlApiKey?: string
    includedPaths?: string[]
    excludedPaths?: string[]
    maxPages?: number
    crawlEntireDomain?: boolean
  },
  sitemap: FirecrawlSitemapMode,
): Promise<string[]> => {
  const crawlUrl = new URL(`${config.firecrawlUrl}/v2/crawl`)

  const body: Record<string, unknown> = {
    url: baseUrl,
    sitemap,
    limit: config.maxPages || 500,
    ignoreQueryParameters: true,
  }

  if (config.includedPaths && config.includedPaths.length > 0) {
    body.includePaths = config.includedPaths
  }

  if (config.excludedPaths && config.excludedPaths.length > 0) {
    body.excludePaths = config.excludedPaths
  }

  if (config.crawlEntireDomain) {
    body.crawlEntireDomain = true
  }

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  }

  if (config.firecrawlApiKey) {
    headers['Authorization'] = `Bearer ${config.firecrawlApiKey}`
  }

  const response = await fetchFirecrawl(
    crawlUrl,
    {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(120000),
    },
    'crawl endpoint',
  )

  if (!response.ok) {
    const errorBody = await response.text().catch(() => '')
    throw new Error(
      `Firecrawl crawl failed for ${baseUrl}: ${response.status} ${response.statusText}${errorBody ? ` - ${errorBody}` : ''}`,
    )
  }

  const data = await response.json()

  if (!data.success || !data.id) {
    throw new Error(
      `Firecrawl crawl returned unsuccessful for ${baseUrl}: ${data.error || 'Unknown error'}`,
    )
  }

  return waitForCrawlResults({
    crawlId: data.id,
    firecrawlApiKey: config.firecrawlApiKey,
    firecrawlUrl: config.firecrawlUrl,
  })
}

const parseScrapeResponse = (url: string, data: Record<string, any>): FirecrawlScrapeResult => {
  const d = data.data
  const screenshot = d.screenshot || d.actions?.screenshots?.[0] || null

  return {
    markdown: d.markdown || '',
    html: d.html || null,
    rawHtml: d.rawHtml || null,
    links: d.links || null,
    screenshot: typeof screenshot === 'string' ? screenshot : screenshot?.url || screenshot?.data || null,
    metadata: {
      title: d.metadata?.title || '',
      description: d.metadata?.description || '',
      language: d.metadata?.language || null,
      sourceURL: d.metadata?.sourceURL || url,
      url: d.metadata?.url || url,
      keywords: d.metadata?.keywords || '',
      statusCode: d.metadata?.statusCode || 0,
      contentType: d.metadata?.contentType || '',
      error: d.metadata?.error || null,
    },
  }
}

const requestScrape = async (
  url: string,
  config: FirecrawlConfig,
  options: { includeScreenshot: boolean },
): Promise<FirecrawlScrapeResult> => {
  const scrapeUrl = new URL(`${config.url}/v2/scrape`)

  const formats: (string | { type: string; fullPage?: boolean })[] = ['markdown', 'rawHtml', 'links']

  if (options.includeScreenshot) {
    formats.push({ type: 'screenshot', fullPage: true })
  }

  const body: Record<string, unknown> = {
    url,
    formats,
    onlyMainContent: true,
    maxAge: config.maxAge ?? 172800000,
    waitFor: config.waitFor ?? 1000,
    removeBase64Images: true,
    blockAds: true,
    proxy: 'auto' as const,
  }

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  }

  if (config.apiKey) {
    headers['Authorization'] = `Bearer ${config.apiKey}`
  }

  const response = await fetchFirecrawl(
    scrapeUrl,
    {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(120000),
    },
    'scrape endpoint',
  )

  if (!response.ok) {
    const errorBody = await response.text().catch(() => '')
    throw new Error(
      `Firecrawl scrape failed for ${url}: ${response.status} ${response.statusText}${errorBody ? ` - ${errorBody}` : ''}`,
    )
  }

  const data = await response.json()

  if (!data.success || !data.data) {
    throw new Error(
      `Firecrawl scrape returned unsuccessful for ${url}: ${data.error || data.warning || 'Unknown error'}`,
    )
  }

  const result = parseScrapeResponse(url, data)
  return {
    ...result,
    screenshotError: options.includeScreenshot && !result.screenshot
      ? data.warning || 'Firecrawl returned no screenshot'
      : null,
  }
}

export async function scrapePage(
  url: string,
  config: FirecrawlConfig,
): Promise<FirecrawlScrapeResult> {
  const includeScreenshot = config.screenshotEnabled !== false
  if (!includeScreenshot) {
    return requestScrape(url, config, { includeScreenshot: false })
  }

  try {
    return await requestScrape(url, config, { includeScreenshot: true })
  } catch (error) {
    const screenshotFailure = error instanceof Error ? error : new Error(String(error))
    const result = await requestScrape(url, config, { includeScreenshot: false })
    return {
      ...result,
      screenshotError: screenshotFailure.message,
    }
  }
}

export async function discoverUrls(
  baseUrl: string,
  config: {
    firecrawlUrl: string
    firecrawlApiKey?: string
    includedPaths?: string[]
    excludedPaths?: string[]
    maxPages?: number
    crawlEntireDomain?: boolean
  },
): Promise<string[]> {
  let results = await startCrawl(baseUrl, config, 'include')

  if (results.length === 0) {
    results = await startCrawl(baseUrl, config, 'skip')
  }

  return [...new Set(results)]
}
