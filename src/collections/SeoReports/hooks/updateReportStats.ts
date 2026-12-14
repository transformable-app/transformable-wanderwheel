import type { CollectionAfterChangeHook, CollectionAfterDeleteHook } from 'payload'

import type { SeoReportRun } from '@/payload-types'

export const updateReportStats: CollectionAfterChangeHook<SeoReportRun> = async ({
  doc,
  req,
  operation,
}) => {
  if (operation === 'create' || operation === 'update') {
    const pages = doc.pages || []
    const successfulScans = pages.filter((p) => p?.statusCode && p.statusCode < 400).length
    const failedScans = pages.length - successfulScans

    if (pages.length > 0 && operation === 'update') {
      await req.payload.update({
        collection: 'seo-report-runs',
        id: doc.id,
        data: {
          successfulScans,
          failedScans,
        },
        req,
      })
    }
  }

  return doc
}

export const deleteOldestRuns: CollectionAfterDeleteHook<SeoReportRun> = async ({
  doc,
  req,
}) => {
  try {
    const seoSettings = await req.payload.findGlobal({
      slug: 'seo-settings',
      depth: 0,
      overrideAccess: true,
      req,
    })

    if (seoSettings.keepAllReports) {
      return doc
    }

    const maxReports = seoSettings.maxReports || 0
    if (maxReports <= 0) {
      return doc
    }

    const allRuns = await req.payload.find({
      collection: 'seo-report-runs',
      depth: 0,
      limit: maxReports + 100,
      overrideAccess: true,
      req,
      sort: '-createdAt',
    })

    if (allRuns.totalDocs <= maxReports) {
      return doc
    }

    const runsToDelete = allRuns.docs.slice(maxReports)

    for (const run of runsToDelete) {
      await req.payload.delete({
        collection: 'seo-report-runs',
        id: run.id,
        overrideAccess: true,
        req,
      })
    }

    req.payload.logger.info(
      `SEO Report Runs retention: deleted ${runsToDelete.length} oldest runs (keeping ${maxReports})`,
    )
  } catch (error) {
    req.payload.logger.error(`Error applying SEO report retention: ${error}`)
  }

  return doc
}
