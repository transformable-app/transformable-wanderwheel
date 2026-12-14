import type { CollectionAfterChangeHook } from 'payload'

export const applyRunRetention: CollectionAfterChangeHook = async ({ doc, req }) => {
  if (doc.status !== 'completed' && doc.status !== 'failed' && doc.status !== 'errored') return doc
  const settings = await req.payload.findGlobal({ slug: 'seo-settings', depth: 0, overrideAccess: true, req })
  if (settings.keepAllReports || !settings.maxReports || settings.maxReports < 1) return doc
  const reportID = typeof doc.report === 'object' ? doc.report.id : doc.report
  const runs = await req.payload.find({
    collection: 'seo-report-runs',
    depth: 0,
    limit: settings.maxReports + 100,
    pagination: false,
    overrideAccess: true,
    req,
    sort: '-createdAt',
    where: { report: { equals: reportID } },
  })
  for (const oldRun of runs.docs.slice(settings.maxReports)) {
    await req.payload.delete({ collection: 'seo-report-runs', id: oldRun.id, overrideAccess: true, req })
  }
  return doc
}
