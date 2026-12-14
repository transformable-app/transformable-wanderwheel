interface LighthouseAudit {
  displayValue?: string
  score?: number
  numericValue?: number
  numericUnit?: string
}

interface LighthouseCategory {
  score: number | null
}

interface LighthouseResult {
  audits: Record<string, LighthouseAudit>
  categories: Record<string, LighthouseCategory>
}

interface CruxMetric {
  category: string
  percentile: number
}

interface LoadingExperience {
  metrics: Record<string, CruxMetric>
  overall_category: string
}

interface PageSpeedResponse {
  lighthouseResult: LighthouseResult
  loadingExperience?: LoadingExperience
  originLoadingExperience?: LoadingExperience
}

export interface CoreWebVitals {
  lcp: string | null
  fcP: string | null
  speedIndex: string | null
  tbt: string | null
  inp: string | null
  cls: string | null
  ttfb: string | null
  performanceScore: number | null
}

export interface CruxMetrics {
  cruxFcpCategory: string | null
  cruxInpCategory: string | null
  cruxLcpCategory: string | null
}

export interface PageSpeedResult {
  coreWebVitals: CoreWebVitals
  crux: CruxMetrics
  rawResponse: PageSpeedResponse
}

export async function analyzePage(
  url: string,
  options: {
    googlePagespeedApiKey?: string
    strategy?: 'mobile' | 'desktop'
  } = {},
): Promise<PageSpeedResult> {
  const apiEndpoint = 'https://www.googleapis.com/pagespeedonline/v5/runPagespeed'
  const urlParam = new URL(apiEndpoint)
  urlParam.searchParams.set('url', url)
  urlParam.searchParams.set('strategy', options.strategy || 'mobile')
  urlParam.searchParams.set('category', 'PERFORMANCE')
  urlParam.searchParams.set('locale', 'en_US')

  if (options.googlePagespeedApiKey) {
    urlParam.searchParams.set('key', options.googlePagespeedApiKey)
  }

  const response = await fetch(urlParam.toString(), {
    signal: AbortSignal.timeout(60000),
  })

  if (!response.ok) {
    const errorText = await response.text().catch(() => '')
    throw new Error(
      `PageSpeed API failed for ${url}: ${response.status} ${response.statusText}${errorText ? ` - ${errorText}` : ''}`,
    )
  }

  const data: PageSpeedResponse = await response.json()

  const lighthouse = data.lighthouseResult
  const audits = lighthouse.audits || {}
  const categories = lighthouse.categories || {}

  const getAudit = (id: string): LighthouseAudit | undefined => audits[id]

  const coreWebVitals: CoreWebVitals = {
    lcp: getAudit('largest-contentful-paint')?.displayValue || null,
    fcP: getAudit('first-contentful-paint')?.displayValue || null,
    speedIndex: getAudit('speed-index')?.displayValue || null,
    tbt: getAudit('total-blocking-time')?.displayValue || null,
    inp: getAudit('interaction-to-next-paint')?.displayValue || null,
    cls: getAudit('cumulative-layout-shift')?.displayValue || null,
    ttfb: getAudit('server-response-time')?.displayValue || null,
    performanceScore: categories['performance']?.score
      ? Math.round((categories['performance'].score || 0) * 100)
      : null,
  }

  const crux: CruxMetrics = {
    cruxFcpCategory:
      data.loadingExperience?.metrics?.FIRST_CONTENTFUL_PAINT_MS?.category || null,
    cruxInpCategory:
      data.loadingExperience?.metrics?.INTERACTION_TO_NEXT_PAINT?.category || null,
    cruxLcpCategory:
      data.loadingExperience?.metrics?.LARGEST_CONTENTFUL_PAINT_MS?.category || null,
  }

  return {
    coreWebVitals,
    crux,
    rawResponse: data,
  }
}
