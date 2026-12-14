import type { TaskConfig } from 'payload'

import { scrapePage, discoverUrls } from '@/lib/seo/firecrawl'
import { analyzeHtml } from '@/lib/seo/htmlAnalyzer'
import { generateIssues } from '@/lib/seo/issueGenerator'
import { normalizeSiteUrl } from '@/lib/seo/normalizeSiteUrl'
import { analyzePage } from '@/lib/seo/pagespeed'
import { checkLinks } from '@/lib/seo/linkChecker'
import {
  failSeoScanBeforeRun,
  recoverInterruptedSeoRunsForReport,
} from '@/jobs/recoverStaleJobState'
import { saveScreenshotToMedia } from '@/lib/seo/saveScreenshotToMedia'
import { getServerSideURL } from '@/utilities/getURL'
import { buildSeoEvaluation } from '@/lib/seo/evaluation'
import { generateAiNarrative } from '@/lib/seo/aiNarrative'
import { deliverSeoReportEmails } from '@/lib/seo/emailReport'
import { captureBrowserlessHomepage } from '@/lib/seo/browserless'

interface SeoScanTaskInput {
  reportID: string
  triggeredBy?: 'manual' | 'scheduled' | 'deploy-hook' | 'api'
  triggeredByUser?: string
}

interface SeoScanTaskOutput {
  reportID: string
  runID: string
  status: 'completed' | 'failed'
  totalScans: number
  successfulScans: number
  failedScans: number
}

const resolveSourceDocument = async (
  payload: any,
  url: string,
  siteUrl: string,
  servedSiteUrl: string,
  req: any,
) => {
  try {
    const parsed = new URL(url)
    const base = new URL(siteUrl)
    const servedBase = new URL(servedSiteUrl)
    if (parsed.origin !== base.origin || parsed.origin !== servedBase.origin) return undefined
    const segments = parsed.pathname.split('/').filter(Boolean)
    const candidates: Array<{ collection: string; slug: string }> = []
    if (segments.length === 0) candidates.push({ collection: 'pages', slug: 'home' })
    if (segments.length === 2 && segments[0] === 'posts') candidates.push({ collection: 'posts', slug: segments[1] })
    if (segments.length === 1) candidates.push({ collection: 'pages', slug: segments[0] })
    for (const candidate of candidates) {
      const result = await payload.find({ collection: candidate.collection, depth: 0, draft: false, limit: 1, pagination: false, overrideAccess: true, req, where: { and: [{ slug: { equals: candidate.slug } }, { _status: { equals: 'published' } }] } })
      if (result.docs[0]?.id) return { relationTo: candidate.collection, value: result.docs[0].id }
    }
  } catch {
    // A crawl URL may be external or malformed; it simply remains URL-only.
  }
  return undefined
}

const getExpectedPublicUrls = async (payload: any, siteUrl: string, req: any, enabledCollections?: string[]): Promise<string[]> => {
  const origin = new URL(siteUrl).origin
  const urls = new Set<string>([`${origin}/`])
  if (!enabledCollections || enabledCollections.includes('posts')) urls.add(`${origin}/posts`)
  const collections: Array<{ collection: 'pages' | 'posts'; path: (slug: string) => string }> = [
    { collection: 'pages', path: (slug) => (slug === 'home' ? '/' : `/${slug}`) },
    { collection: 'posts', path: (slug) => `/posts/${slug}` },
  ]
  for (const { collection, path } of collections.filter(({ collection }) => !enabledCollections || enabledCollections.includes(collection))) {
    const result = await payload.find({
      collection,
      depth: 0,
      draft: false,
      limit: 10000,
      pagination: false,
      overrideAccess: true,
      req,
      select: { slug: true },
      where: { _status: { equals: 'published' } },
    })
    result.docs.forEach((doc: { slug?: string | null }) => {
      if (doc.slug) urls.add(new URL(path(doc.slug), origin).href)
    })
  }
  return [...urls]
}

export const seoScanJob: TaskConfig<{
  input: SeoScanTaskInput
  output: SeoScanTaskOutput
}> = {
  slug: 'runSeoScan',
  label: 'Run SEO Scan',
  inputSchema: [
    {
      name: 'reportID',
      type: 'text',
      required: true,
    },
    {
      name: 'triggeredBy',
      type: 'select',
      options: ['manual', 'scheduled', 'deploy-hook', 'api'],
    },
    {
      name: 'triggeredByUser',
      type: 'text',
    },
  ],
  outputSchema: [
    {
      name: 'reportID',
      type: 'text',
      required: true,
    },
    {
      name: 'runID',
      type: 'text',
      required: true,
    },
    {
      name: 'status',
      type: 'select',
      options: ['completed', 'failed'],
      required: true,
    },
    {
      name: 'totalScans',
      type: 'number',
      required: true,
    },
    {
      name: 'successfulScans',
      type: 'number',
      required: true,
    },
    {
      name: 'failedScans',
      type: 'number',
      required: true,
    },
  ],
  handler: async ({ input, req }) => {
    const payload = req.payload as any
    const reportId = input.reportID
    let runId: string | undefined
    let startedAt: Date | undefined

    payload.logger.info('SEO Scan job started')

    try {
      await recoverInterruptedSeoRunsForReport({ reportId, req })

      const report = await payload.findByID({
        collection: 'seo-reports',
        id: reportId,
        depth: 0,
        overrideAccess: true,
        req,
      })

      const seoSettings = await payload.findGlobal({
        slug: 'seo-settings',
        depth: 0,
        overrideAccess: true,
        req,
      })

      if (!seoSettings.firecrawlUrl) {
        throw new Error('Firecrawl URL is not configured in SEO Settings')
      }

      const firecrawlUrl = seoSettings.firecrawlUrl
      const firecrawlApiKey = seoSettings.firecrawlApiKey
      const browserlessUrl = seoSettings.browserlessUrl
      const browserlessToken = seoSettings.browserlessToken
      const browserlessHomepageScreenshotEnabled = seoSettings.browserlessHomepageScreenshotEnabled !== false
      const googlePagespeedApiKey = seoSettings.googlePagespeedApiKey
      const scanConcurrency = seoSettings.scanConcurrency || 3
      const scanMobile = seoSettings.scanMobile !== false
      const screenshotEnabled = seoSettings.screenshotEnabled !== false
      const maxPages = seoSettings.maxPagesPerScan || 500
      const includedPaths = seoSettings.includedPaths?.map((p: { pattern?: string }) => p.pattern).filter(Boolean) as string[] | undefined
      const excludedPaths = seoSettings.excludedPaths?.map((p: { pattern?: string }) => p.pattern).filter(Boolean) as string[] | undefined
      const linkCheckConcurrency = seoSettings.linkCheckConcurrency || 1
      const linkCheckTimeout = seoSettings.linkCheckTimeout || 5000
      const linkCheckRetryErrors = seoSettings.linkCheckRetryErrors !== false
      const linkCheckRetryCount = seoSettings.linkCheckRetryCount || 2
      const linkSkipPatterns = seoSettings.linkSkipPatterns?.map((p: { pattern?: string }) => p.pattern).filter(Boolean) as string[] | undefined
      const linkHeaders = Object.fromEntries(
        seoSettings.linkHeaders
          ?.map((h: { key?: string | null; value?: string | null }) => [h.key?.trim(), h.value ?? ''])
          .filter((h: [string | undefined, string]): h is [string, string] => Boolean(h[0])) ?? [],
      )

      let urlsToScan: string[] = []

      if (!report.siteUrl) {
        throw new Error('Site URL is not configured on this SEO report')
      }

      const siteUrl = normalizeSiteUrl(report.siteUrl)
      payload.logger.info(`Discovering URLs from sitemap: ${siteUrl}`)

      try {
        urlsToScan = await discoverUrls(siteUrl, {
          firecrawlUrl,
          firecrawlApiKey,
          includedPaths,
          excludedPaths,
          maxPages,
          crawlEntireDomain: false,
        })
        const expectedUrls = await getExpectedPublicUrls(payload, siteUrl, req, seoSettings.enabledCollections as string[] | undefined)
        const discoveredSet = new Set(urlsToScan)
        const missingFromSitemap = expectedUrls.filter((url) => !discoveredSet.has(url))
        if (missingFromSitemap.length > 0) {
          payload.logger.warn(
            `Sitemap is missing ${missingFromSitemap.length} published CMS URL(s); adding them to this scan`,
          )
          urlsToScan = [...new Set([...urlsToScan, ...missingFromSitemap])]
        }
        payload.logger.info(`Discovered ${urlsToScan.length} URLs after CMS/sitemap reconciliation`)
      } catch (error) {
        payload.logger.error('Failed to discover URLs:', error)
        throw error
      }

      if (urlsToScan.length === 0) {
        throw new Error('No URLs to scan')
      }

      payload.logger.info(`Starting scan of ${urlsToScan.length} pages`)

      startedAt = new Date()

      const run = await payload.create({
        collection: 'seo-report-runs',
        data: {
          report: report.id,
          startedAt: startedAt.toISOString(),
          status: 'running',
          targetSnapshot: urlsToScan,
          triggeredBy: input.triggeredBy ?? 'manual',
          triggeredByUser: input.triggeredByUser,
        },
        overrideAccess: true,
        req,
      })
      runId = run.id

      let browserlessHomepageScreenshot: string | undefined
      if (browserlessUrl && browserlessHomepageScreenshotEnabled) {
        try {
          const file = await captureBrowserlessHomepage({
            pageUrl: siteUrl,
            token: browserlessToken,
            url: browserlessUrl,
          })
          const media = await payload.create({
            collection: 'media',
            data: { alt: `Homepage screenshot of ${siteUrl}` },
            file,
            overrideAccess: true,
            req,
          })
          browserlessHomepageScreenshot = String(media.id)
        } catch (error) {
          payload.logger.warn(
            `Browserless homepage screenshot was not saved for ${siteUrl}: ${error instanceof Error ? error.message : String(error)}`,
          )
        }
      }

      if (browserlessHomepageScreenshot) {
        await payload.update({
          collection: 'seo-report-runs',
          id: run.id,
          data: { homepageScreenshot: browserlessHomepageScreenshot },
          overrideAccess: true,
          req,
        })
      }

      await payload.update({
        collection: 'seo-reports',
        id: report.id,
        data: {
          lastRun: run.id,
          lastRunAt: startedAt.toISOString(),
          lastStatus: 'running',
        },
        overrideAccess: true,
        req,
      })

      let successfulScans = 0
      let failedScans = 0
      let warningPages = 0
      const allPageScans: Record<string, unknown>[] = []

      for (let i = 0; i < urlsToScan.length; i += scanConcurrency) {
        const batch = urlsToScan.slice(i, i + scanConcurrency)
        payload.logger.info(`Processing batch ${Math.floor(i / scanConcurrency) + 1}: ${batch.length} URLs`)

        const results = await Promise.allSettled(
          batch.map(async (url) => {
            const startTime = Date.now()
            payload.logger.info(`Scanning: ${url}`)

            let scrapeResult
            try {
              scrapeResult = await scrapePage(url, {
                url: firecrawlUrl,
                apiKey: firecrawlApiKey,
                screenshotEnabled,
              })
            } catch (error) {
              payload.logger.error(`Firecrawl scrape failed for ${url}:`, error)
              throw error
            }

            const scrapeDuration = Date.now() - startTime

            const htmlAnalysis = analyzeHtml(
              scrapeResult.rawHtml,
              scrapeResult.markdown,
              scrapeResult.links,
              scrapeResult.metadata.url,
              siteUrl,
            )

            let coreWebVitals = {
              lcp: null as string | null,
              fcP: null as string | null,
              speedIndex: null as string | null,
              tbt: null as string | null,
              inp: null as string | null,
              cls: null as string | null,
              ttfb: null as string | null,
              performanceScore: null as number | null,
            }
            let crux = {
              cruxFcpCategory: null as string | null,
              cruxInpCategory: null as string | null,
              cruxLcpCategory: null as string | null,
            }
            let psaiData: unknown = null
            let pagespeedDuration = 0

            if (googlePagespeedApiKey) {
              const psStartTime = Date.now()
              try {
                const psResult = await analyzePage(url, {
                  googlePagespeedApiKey,
                  strategy: scanMobile ? 'mobile' : 'desktop',
                })
                coreWebVitals = psResult.coreWebVitals
                crux = psResult.crux
                psaiData = psResult.rawResponse
                pagespeedDuration = Date.now() - psStartTime
              } catch (error) {
                payload.logger.warn(`PageSpeed API failed for ${url}:`, error)
              }
            }

            const clsValue = coreWebVitals.cls
              ? parseFloat(coreWebVitals.cls.replace(/[^0-9.]/g, ''))
              : 0

            const internalLinks = htmlAnalysis.links?.filter((link) => link.isInternal).map((link) => {
              const fullUrl = link.url.startsWith('http') ? link.url : `${siteUrl}${link.url.startsWith('/') ? '' : '/'}${link.url}`
              return fullUrl
            }).filter(Boolean) as string[] || []

            let brokenLinkUrls: string[] = []
            if (internalLinks.length > 0) {
              try {
                const linkResult = await checkLinks({
                  urls: internalLinks,
                  concurrency: linkCheckConcurrency,
                  timeout: linkCheckTimeout,
                  retryErrors: linkCheckRetryErrors,
                  retryErrorsCount: linkCheckRetryCount,
                  linksToSkip: linkSkipPatterns,
                  headers: Object.keys(linkHeaders).length > 0 ? linkHeaders : undefined,
                })
                brokenLinkUrls = linkResult.links
                  .filter((link) => link.state === 'BROKEN')
                  .map((link) => link.url)
              } catch (error) {
                payload.logger.warn(`Link check failed for ${url}:`, error)
              }
            }

            const issues = generateIssues({
              statusCode: scrapeResult.metadata.statusCode,
              titleTag: htmlAnalysis.titleTag,
              titleLength: htmlAnalysis.titleLength,
              metaDescription: htmlAnalysis.metaDescription,
              metaDescriptionLength: htmlAnalysis.metaDescriptionLength,
              indexable: htmlAnalysis.indexable,
              viewportMeta: htmlAnalysis.viewportMeta,
              https: htmlAnalysis.https,
              h1Count: htmlAnalysis.h1Count,
              wordCount: htmlAnalysis.wordCount,
              imageCount: htmlAnalysis.imageCount,
              imagesMissingAlt: htmlAnalysis.imagesMissingAlt,
              brokenLinks: brokenLinkUrls,
              ogTitle: htmlAnalysis.ogTitle,
              ogDescription: htmlAnalysis.ogDescription,
              ogImage: htmlAnalysis.ogImage,
              hasSchemaOrg: htmlAnalysis.hasSchemaOrg,
              cls: clsValue,
              lcp: coreWebVitals.lcp || '',
              inp: coreWebVitals.inp || '',
              tbt: coreWebVitals.tbt || '',
              performanceScore: coreWebVitals.performanceScore || 0,
              canonicalUrl: htmlAnalysis.canonicalUrl,
              pageUrl: scrapeResult.metadata.url,
              robotsMeta: htmlAnalysis.robotsMeta,
              schemaTypes: htmlAnalysis.schemaTypes,
              twitterCard: htmlAnalysis.twitterCard,
              redirectChain: scrapeResult.metadata.sourceURL !== scrapeResult.metadata.url
                ? [scrapeResult.metadata.sourceURL, scrapeResult.metadata.url]
                : [],
            })

            const hasCritical = issues.some((issue) => issue.severity === 'critical')
            const hasWarning = issues.some((issue) => issue.severity === 'warning')

            let overallStatus: 'passed' | 'warning' | 'critical' | 'error' = 'passed'
            if (scrapeResult.metadata.statusCode >= 500 || scrapeResult.metadata.error) {
              overallStatus = 'error'
            } else if (hasCritical) {
              overallStatus = 'critical'
            } else if (hasWarning) {
              overallStatus = 'warning'
            }

            const screenshotMediaId = await saveScreenshotToMedia({
              alt: htmlAnalysis.titleTag,
              apiKey: firecrawlApiKey,
              pageUrl: scrapeResult.metadata.url,
              payload,
              req,
              screenshot: scrapeResult.screenshot,
              url: firecrawlUrl,
            })
            if (screenshotEnabled && !screenshotMediaId) {
              payload.logger.warn(
                `Screenshot was not saved for ${scrapeResult.metadata.url}: ${scrapeResult.screenshotError || 'Firecrawl returned no screenshot'}`,
              )
            }

            return {
              url: scrapeResult.metadata.url,
              status: overallStatus,
              statusCode: scrapeResult.metadata.statusCode,
              contentType: scrapeResult.metadata.contentType,
              language: Array.isArray(scrapeResult.metadata.language)
                ? scrapeResult.metadata.language[0]
                : scrapeResult.metadata.language,
              error: scrapeResult.metadata.error,
              lcp: coreWebVitals.lcp,
              fcP: coreWebVitals.fcP,
              speedIndex: coreWebVitals.speedIndex,
              tbt: coreWebVitals.tbt,
              inp: coreWebVitals.inp,
              cls: parseFloat(coreWebVitals.cls || '0'),
              ttfb: coreWebVitals.ttfb,
              performanceScore: coreWebVitals.performanceScore,
              cruxFcpCategory: crux.cruxFcpCategory,
              cruxInpCategory: crux.cruxInpCategory,
              cruxLcpCategory: crux.cruxLcpCategory,
              titleTag: htmlAnalysis.titleTag,
              titleLength: htmlAnalysis.titleLength,
              metaDescription: htmlAnalysis.metaDescription,
              metaDescriptionLength: htmlAnalysis.metaDescriptionLength,
              keywords: htmlAnalysis.keywords,
              canonicalUrl: htmlAnalysis.canonicalUrl,
              robotsMeta: htmlAnalysis.robotsMeta,
              indexable: htmlAnalysis.indexable,
              viewportMeta: htmlAnalysis.viewportMeta,
              https: htmlAnalysis.https,
              headingStructure: htmlAnalysis.headingStructure,
              h1Count: htmlAnalysis.h1Count,
              wordCount: htmlAnalysis.wordCount,
              imageCount: htmlAnalysis.imageCount,
              imagesMissingAlt: htmlAnalysis.imagesMissingAlt,
              internalLinkCount: htmlAnalysis.internalLinkCount,
              externalLinkCount: htmlAnalysis.externalLinkCount,
              internalLinkUrls: htmlAnalysis.links.filter((link) => link.isInternal).map((link) => link.url),
              brokenLinks: brokenLinkUrls,
              responseType: htmlAnalysis.pageSize > 0 ? 'html' : 'other',
              redirectChain:
                scrapeResult.metadata.sourceURL !== scrapeResult.metadata.url
                  ? [scrapeResult.metadata.sourceURL, scrapeResult.metadata.url]
                  : [],
              pageSize: htmlAnalysis.pageSize,
              screenshot: screenshotMediaId,
              mobileFriendly: htmlAnalysis.viewportMeta,
              hasSchemaOrg: htmlAnalysis.hasSchemaOrg,
              schemaTypes: htmlAnalysis.schemaTypes,
              ogTitle: htmlAnalysis.ogTitle,
              ogDescription: htmlAnalysis.ogDescription,
              ogImage: htmlAnalysis.ogImage,
              ogUrl: htmlAnalysis.ogUrl,
              ogLocale: htmlAnalysis.ogLocale,
              twitterCard: htmlAnalysis.twitterCard,
              twitterTitle: htmlAnalysis.twitterTitle,
              twitterDescription: htmlAnalysis.twitterDescription,
              twitterImage: htmlAnalysis.twitterImage,
              issues,
              scannedAt: new Date(),
              scrapeDuration,
              pagespeedDuration,
              psaiData,
            }
          }),
        )

        const pageScans = results
          .map((result, index) => {
            if (result.status === 'fulfilled') {
              successfulScans++
              return result.value
            } else {
              failedScans++
              const url = batch[index]
              payload.logger.error(`Failed to scan ${url}:`, result.reason)
              return {
                url,
                status: 'error' as const,
                statusCode: 0,
                issues: [
                  {
                    severity: 'critical' as const,
                    type: 'scan-failed',
                    message: `Scan failed: ${result.reason?.message || 'Unknown error'}`,
                    suggestion:
                      'The page may be temporarily unavailable to Firecrawl. Re-run the report or check the URL directly.',
                  },
                ],
                scannedAt: new Date(),
              }
            }
          })
          .filter(Boolean)

        if (pageScans.length > 0) {
          const batchWarnings = pageScans.filter((p: any) => p?.status === 'warning').length
          warningPages += batchWarnings
          allPageScans.push(...pageScans)

          await Promise.all(pageScans.map(async (pageScan: any) => {
            const sourceDocument = await resolveSourceDocument(
              payload,
              pageScan.url,
              siteUrl,
              getServerSideURL(),
              req,
            )
            await payload.create({
              collection: 'seo-report-results',
              data: {
                run: run.id,
                url: pageScan.url,
                sourceDocument,
                status: pageScan.status,
                statusCode: pageScan.statusCode,
                canonicalUrl: pageScan.canonicalUrl,
                robotsMeta: pageScan.robotsMeta,
                indexable: pageScan.indexable,
                titleTag: pageScan.titleTag,
                titleLength: pageScan.titleLength,
                metaDescription: pageScan.metaDescription,
                metaDescriptionLength: pageScan.metaDescriptionLength,
                h1Count: pageScan.h1Count,
                wordCount: pageScan.wordCount,
                imageCount: pageScan.imageCount,
                imagesMissingAlt: pageScan.imagesMissingAlt,
                internalLinkCount: pageScan.internalLinkCount,
                externalLinkCount: pageScan.externalLinkCount,
                internalLinkUrls: pageScan.internalLinkUrls,
                brokenLinks: (pageScan.brokenLinks ?? []).map((url: string) => ({ url })),
                https: pageScan.https,
                viewportMeta: pageScan.viewportMeta,
                hasSchemaOrg: pageScan.hasSchemaOrg,
                schemaTypes: pageScan.schemaTypes,
                ogTitle: pageScan.ogTitle,
                ogDescription: pageScan.ogDescription,
                ogImage: pageScan.ogImage,
                twitterCard: pageScan.twitterCard,
                twitterTitle: pageScan.twitterTitle,
                twitterDescription: pageScan.twitterDescription,
                twitterImage: pageScan.twitterImage,
                headingStructure: pageScan.headingStructure,
                redirectChain: pageScan.redirectChain,
                performanceScore: pageScan.performanceScore,
                lcp: pageScan.lcp,
                inp: pageScan.inp,
                cls: pageScan.cls,
                issues: pageScan.issues ?? [],
                scannedAt: pageScan.scannedAt ?? new Date().toISOString(),
                screenshot: pageScan.screenshot,
              },
              overrideAccess: true,
              req,
            })
          }))

          await payload.update({
            collection: 'seo-report-runs',
            id: run.id,
            data: {
              pages: allPageScans,
              successfulScans,
              failedScans,
            },
            overrideAccess: true,
            req,
          })
        }

        if (i + scanConcurrency < urlsToScan.length) {
          await new Promise((resolve) => setTimeout(resolve, 1000))
        }
      }

      const finishedAt = new Date()
      const lastStatus = failedScans > 0 && successfulScans === 0 ? 'failed' : 'completed'
      const normalizeComparableUrl = (value: string): string | null => {
        try {
          const parsed = new URL(value)
          const pathname = parsed.pathname.replace(/\/+$/, '') || '/'
          return `${parsed.origin}${pathname}`
        } catch {
          return null
        }
      }
      const normalizedHomepageUrl = normalizeComparableUrl(siteUrl)
      const homepageScreenshot = normalizedHomepageUrl
        ? allPageScans.find((page) => normalizeComparableUrl(String(page.url)) === normalizedHomepageUrl)?.screenshot
        : undefined

      await payload.update({
        collection: 'seo-report-runs',
        id: run.id,
        data: {
          status: lastStatus,
          finishedAt: finishedAt.toISOString(),
          durationMs: finishedAt.getTime() - startedAt.getTime(),
          pages: allPageScans,
          successfulScans,
          failedScans,
          homepageScreenshot: browserlessHomepageScreenshot || (typeof homepageScreenshot === 'string' ? homepageScreenshot : undefined),
        },
        overrideAccess: true,
        req,
      })

      const resultDocs = await payload.find({
        collection: 'seo-report-results',
        depth: 0,
        limit: urlsToScan.length + 10,
        pagination: false,
        overrideAccess: true,
        req,
        where: { run: { equals: run.id } },
      })
      const inboundCounts = new Map<string, number>()
      resultDocs.docs.forEach((result: any) => {
        ;(result.internalLinkUrls || []).forEach((link: string) => {
          try {
            const normalized = new URL(link, siteUrl).href.replace(/\/$/, '')
            inboundCounts.set(normalized, (inboundCounts.get(normalized) || 0) + 1)
          } catch {
            // Ignore malformed links; the page-level audit already records them.
          }
        })
      })
      for (const result of resultDocs.docs as any[]) {
        const normalizedUrl = new URL(result.url, siteUrl).href.replace(/\/$/, '')
        const issueTypes = new Set((result.issues || []).map((issue: any) => issue.type))
        const opportunities: Array<{ type: string; severity: string; summary: string; recommendation: string }> = []
        if ((inboundCounts.get(normalizedUrl) || 0) === 0) opportunities.push({ type: 'orphaned', severity: 'warning', summary: 'No internal pages link to this URL.', recommendation: 'Add a relevant contextual link from an indexable page.' })
        if (issueTypes.has('missing-title') || issueTypes.has('missing-meta-description')) opportunities.push({ type: 'metadata', severity: 'warning', summary: 'Search metadata is incomplete.', recommendation: 'Add an SEO title and meta description in the editor.' })
        if (issueTypes.has('missing-canonical') || issueTypes.has('invalid-canonical')) opportunities.push({ type: 'canonical', severity: 'warning', summary: 'Canonical URL needs attention.', recommendation: 'Render a stable absolute canonical URL.' })
        if (issueTypes.has('missing-schema-org') || issueTypes.has('schema-without-type')) opportunities.push({ type: 'schema', severity: 'info', summary: 'Structured data is missing or incomplete.', recommendation: 'Choose a supported schema type and validate its required properties.' })
        if (result.sourceDocument) {
          const sourceID = typeof result.sourceDocument === 'object' ? result.sourceDocument.value || result.sourceDocument.id : result.sourceDocument
          const relation = typeof result.sourceDocument === 'object' ? result.sourceDocument.relationTo : undefined
          if (sourceID && relation) {
            const source = await payload.findByID({ collection: relation, id: sourceID, depth: 0, overrideAccess: true, req })
            const seo = source?.seoContent || source?.meta?.seoContent
            const minLinks = seoSettings.cornerstoneMinInboundLinks || 3
            if (seo?.cornerstone && (inboundCounts.get(normalizedUrl) || 0) < minLinks) opportunities.push({ type: 'orphaned', severity: 'warning', summary: 'Cornerstone content has too few internal inbound links.', recommendation: `Add at least ${minLinks} relevant internal links to this cornerstone page.` })
            const staleDays = seoSettings.staleContentDays || 180
            if (seo?.cornerstone && source.updatedAt && Date.now() - new Date(source.updatedAt).getTime() > staleDays * 86400000) opportunities.push({ type: 'freshness', severity: 'info', summary: 'Cornerstone content may be stale.', recommendation: 'Review and refresh this page, then record a new SEO audit.' })
          }
        }
        for (const opportunity of opportunities) {
          const fingerprint = `${result.url}:${opportunity.type}`
          const existing = await payload.find({ collection: 'seo-opportunities', depth: 0, limit: 1, pagination: false, overrideAccess: true, req, where: { fingerprint: { equals: fingerprint } } })
          const data = {
            run: run.id,
            url: result.url,
            sourceDocument: result.sourceDocument,
            ...opportunity,
            fingerprint,
            evidence: { inboundLinks: inboundCounts.get(normalizedUrl) || 0, issueTypes: [...issueTypes] },
          }
          if (existing.docs[0]) await payload.update({
            collection: 'seo-opportunities',
            id: existing.docs[0].id,
            data: { ...data, status: existing.docs[0].status === 'resolved' ? 'resolved' : 'open' },
            overrideAccess: true,
            req,
          })
          else await payload.create({
            collection: 'seo-opportunities',
            data,
            overrideAccess: true,
            req,
          })
        }
      }

      const opportunityDocs = await payload.find({
        collection: 'seo-opportunities', depth: 0, limit: 10000, pagination: false,
        overrideAccess: true, req, where: { run: { equals: run.id } },
      })
      const evaluation = buildSeoEvaluation(resultDocs.docs as any[], opportunityDocs.docs as any[])
      const aiSummary = await generateAiNarrative(evaluation, { enabled: seoSettings.aiSummaryEnabled === true, model: seoSettings.aiSummaryModel || undefined })
      await payload.update({
        collection: 'seo-report-runs', id: run.id,
        data: { evaluation, aiSummary }, overrideAccess: true, req,
      })
      const emailDelivery = await deliverSeoReportEmails({ payload, req, reportID: report.id, reportName: report.name, siteUrl, evaluation, aiSummary })
      await payload.update({ collection: 'seo-report-runs', id: run.id, data: { emailDelivery }, overrideAccess: true, req })

      await payload.update({
        collection: 'seo-reports',
        id: report.id,
        data: {
          lastRun: run.id,
          lastRunAt: finishedAt.toISOString(),
          lastStatus,
          lastScannedCount: successfulScans + failedScans,
          lastFailedCount: failedScans,
          lastWarningCount: warningPages,
        },
        overrideAccess: true,
        req,
      })

      payload.logger.info(
        `SEO Scan completed: ${successfulScans} successful, ${failedScans} failed out of ${urlsToScan.length} pages`,
      )

      return {
        output: {
          reportID: input.reportID,
          runID: run.id,
          status: lastStatus,
          totalScans: successfulScans + failedScans,
          successfulScans,
          failedScans,
        },
      }
    } catch (error) {
      if (!runId) {
        await failSeoScanBeforeRun({ error, reportId, req })
      } else {
        const finishedAt = new Date()
        const serializedError =
          error instanceof Error
            ? { message: error.message, name: error.name, stack: error.stack }
            : { message: String(error) }

        await payload.update({
          collection: 'seo-report-runs',
          id: runId,
          data: {
            status: 'errored',
            finishedAt: finishedAt.toISOString(),
            durationMs: startedAt ? finishedAt.getTime() - startedAt.getTime() : undefined,
            error: serializedError,
          },
          overrideAccess: true,
          req,
        })

        await payload.update({
          collection: 'seo-reports',
          id: reportId,
          data: {
            lastRun: runId,
            lastRunAt: finishedAt.toISOString(),
            lastStatus: 'errored',
          },
          overrideAccess: true,
          req,
        })
      }

      throw error
    }
  },
}
