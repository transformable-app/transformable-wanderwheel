import type {
  CheckOptions,
  LinkResult,
  RedirectInfo,
  StatusCodeWarning,
} from 'linkinator'

const importLinkinator = new Function('specifier', 'return import(specifier)') as (
  specifier: string,
) => Promise<typeof import('linkinator')>

export type LinkCheckState = 'OK' | 'BROKEN' | 'SKIPPED'

export type LinkCheckWarningType = 'redirect' | 'http-insecure' | 'status-code'

export interface LinkCheckWarning {
  type: LinkCheckWarningType
  url: string
  status?: number
  targetUrl?: string
}

export interface LinkCheckResult {
  url: string
  parent?: string
  state: LinkCheckState
  status?: number
  failureReason?: string
}

export interface LinkCheckSummary {
  passed: boolean
  checkedCount: number
  okCount: number
  brokenCount: number
  skippedCount: number
  warningCount: number
  links: LinkCheckResult[]
  warnings: LinkCheckWarning[]
}

export interface CheckLinksOptions {
  urls: string[]
  concurrency?: number
  timeout?: number
  retryErrors?: boolean
  retryErrorsCount?: number
  retryErrorsJitter?: number
  linksToSkip?: string[]
  headers?: Record<string, string>
  urlRewriteExpressions?: Array<{ pattern: RegExp; replacement: string }>
  statusCodes?: Record<string, 'error' | 'ok' | 'skip' | 'warn'>
  checkFragments?: boolean
  checkCss?: boolean
  cleanUrls?: boolean
  directoryListing?: boolean
  markdown?: boolean
  recurse?: boolean
  redirects?: 'allow' | 'error' | 'warn'
  requireHttps?: 'error' | 'off' | 'warn'
  userAgent?: string
  allowInsecureCerts?: boolean
}

export async function checkLinks(options: CheckLinksOptions): Promise<LinkCheckSummary> {
  const {
    urls,
    concurrency,
    timeout,
    retryErrors,
    retryErrorsCount,
    retryErrorsJitter,
    linksToSkip,
    headers,
    urlRewriteExpressions,
    statusCodes,
    checkFragments,
    checkCss,
    cleanUrls,
    directoryListing,
    markdown,
    recurse,
    redirects,
    requireHttps,
    userAgent,
    allowInsecureCerts,
  } = options

  const { LinkChecker } = await importLinkinator('linkinator')
  const checker = new LinkChecker()

  const warnings: LinkCheckWarning[] = []

  checker.on('redirect', (details: RedirectInfo) => {
    warnings.push({
      status: details.status,
      targetUrl: details.targetUrl,
      type: 'redirect',
      url: details.url,
    })
  })

  checker.on('httpInsecure', (details) => {
    warnings.push({
      type: 'http-insecure',
      url: details.url,
    })
  })

  checker.on('statusCodeWarning', (details: StatusCodeWarning) => {
    warnings.push({
      status: details.status,
      type: 'status-code',
      url: details.url,
    })
  })

  checker.on('pagestart', (link: string) => {
    console.log(`[link-check] scanning ${link}`)
  })

  const checkOptions: CheckOptions = {
    path: urls,
    concurrency: concurrency ?? 1,
    timeout: timeout ?? 5000,
    retryErrors: retryErrors ?? true,
    retryErrorsCount: retryErrorsCount ?? 2,
    retryErrorsJitter: retryErrorsJitter ?? 2000,
    linksToSkip,
    headers,
    urlRewriteExpressions: urlRewriteExpressions?.length ? urlRewriteExpressions : undefined,
    statusCodes: statusCodes && Object.keys(statusCodes).length > 0 ? statusCodes : undefined,
    checkFragments,
    checkCss,
    cleanUrls,
    directoryListing,
    markdown,
    recurse: recurse ?? false,
    redirects: redirects ?? undefined,
    requireHttps: requireHttps ?? undefined,
    userAgent,
    allowInsecureCerts,
  }

  const result = await checker.check(checkOptions)

  const okCount = result.links.filter((link) => link.state === 'OK').length
  const brokenCount = result.links.filter((link) => link.state === 'BROKEN').length
  const skippedCount = result.links.filter((link) => link.state === 'SKIPPED').length

  return {
    passed: result.passed,
    checkedCount: result.links.length,
    okCount,
    brokenCount,
    skippedCount,
    warningCount: warnings.length,
    links: result.links.map((link) => ({
      url: link.url,
      parent: link.parent,
      state: link.state,
      status: link.status,
      failureReason: serializeFailureDetails(link),
    })),
    warnings,
  }
}

function serializeFailureDetails(result: LinkResult): string | undefined {
  if (!result.failureDetails?.length) return undefined

  return result.failureDetails
    .map((detail) => {
      if (detail instanceof Error) return detail.message
      return `HTTP ${detail.status}${detail.url ? ` at ${detail.url}` : ''}`
    })
    .join('\n')
}
