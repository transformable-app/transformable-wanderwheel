import configPromise from '@payload-config'
import { unstable_noStore } from 'next/cache'
import { headers } from 'next/headers'
import { getPayload } from 'payload'
import React from 'react'

import { getDefaultReportingColumns, isReportingColumnAllowed, isReportingSource, type ReportingSource } from './columns'
import { buildSeoEvaluation, type SeoEvaluation } from '@/lib/seo/evaluation'
import { checkRole } from '@/access/utilities'
import { ReportingTable, type ReportingColumn, type ReportingRow } from './Component.client'

type ReportingBlockProps = {
  columns?: ReportingColumn[] | null
  description?: string | null
  id?: string
  linkCheck?: string | { id: string } | null
  linkRun?: string | { id: string } | null
  pageSize?: string | null
  roles?: Array<string | { id?: string }> | null
  runMode?: 'latest' | 'specific' | null
  seoReport?: string | { id: string } | null
  seoRun?: string | { id: string } | null
  showHomepagePreview?: boolean | null
  source?: 'linkChecks' | 'seoResults' | 'seoOpportunities' | 'seoIssues' | 'seoEvaluation' | null
  title?: string | null
}

const getRelationshipID = (value: unknown): string | undefined => {
  if (typeof value === 'string') return value
  if (value && typeof value === 'object' && 'id' in value && typeof value.id === 'string') return value.id
  return undefined
}

const normalizeRow = (row: Record<string, unknown>): ReportingRow => {
  const normalized = { ...row }
  if (normalized.scannedAt && typeof normalized.scannedAt === 'string') normalized.scannedAt = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium' }).format(new Date(normalized.scannedAt))
  return normalized
}

const issueSeverityOrder: Record<string, number> = { critical: 0, warning: 1, info: 2 }

const flattenSeoIssues = (rows: ReportingRow[]): ReportingRow[] => rows.flatMap((row) => {
  if (!Array.isArray(row.issues)) return []

  return row.issues.flatMap((issue, index) => {
    if (!issue || typeof issue !== 'object') return []
    const issueRecord = issue as Record<string, unknown>
    return [{
      id: `${String(row.id ?? row.url)}-${index}`,
      message: issueRecord.message,
      recommendation: issueRecord.suggestion,
      scannedAt: row.scannedAt,
      severity: issueRecord.severity,
      type: issueRecord.type,
      url: row.url,
    }]
  })
})

export const ReportingBlock: React.FC<ReportingBlockProps> = async ({ columns, description, id, linkCheck, linkRun, pageSize, runMode, seoReport, seoRun, showHomepagePreview, source, title, roles }) => {
  unstable_noStore()
  const selectedRunID = getRelationshipID(source === 'linkChecks' ? linkRun : seoRun)
  const isEvaluation = source === 'seoEvaluation'
  const reportingSource: ReportingSource = isReportingSource(source) ? source : 'seoResults'
  const selectedColumns = (columns ?? []).filter((column) => isReportingColumnAllowed(reportingSource, column.field)) as ReportingColumn[]
  const displayColumns = selectedColumns.length ? selectedColumns : getDefaultReportingColumns(reportingSource)

  const payload = await getPayload({ config: configPromise })
  const requestHeaders = await headers()
  const { user } = await payload.auth({ headers: requestHeaders })
  if (user?.collection !== 'users') return null
  const roleIDs = (user?.roles ?? []).map((role) => typeof role === 'string' ? role : role.id).filter((id): id is string => typeof id === 'string')
  const allowedRoleIDs = (roles ?? []).map((role) => typeof role === 'string' ? role : role?.id).filter((id): id is string => typeof id === 'string')
  const isAdmin = checkRole(['Admin'], user)
  if (!user || (!isAdmin && (allowedRoleIDs.length === 0 || !allowedRoleIDs.some((id) => roleIDs.includes(id))))) return null
  let runID = selectedRunID
  if (!runID && runMode !== 'specific') {
    const reportID = getRelationshipID(source === 'linkChecks' ? linkCheck : seoReport)
    const latestRun = await payload.find({
      collection: source === 'linkChecks' ? 'link-check-runs' : 'seo-report-runs',
      depth: 0,
      limit: 1,
      overrideAccess: true,
      pagination: false,
      sort: '-finishedAt',
      where: {
        and: [
          reportID
            ? { [source === 'linkChecks' ? 'check' : 'report']: { equals: reportID } }
            : {},
          { status: { in: source === 'linkChecks' ? ['passed', 'failed'] : ['completed', 'failed'] } },
        ],
      },
    })
    runID = latestRun.docs[0]?.id
  }
  if (!runID) return null

  let rows: ReportingRow[] = []
  if (source === 'linkChecks') {
    const run = await payload.findByID({ collection: 'link-check-runs', depth: 0, id: runID, overrideAccess: true })
    rows = (run.results ?? []).map((row) => normalizeRow(row as unknown as Record<string, unknown>))
  } else if (source === 'seoIssues') {
    const resultRows: ReportingRow[] = []
    let page = 1
    let hasNextPage = true
    while (hasNextPage) {
      const result = await payload.find({
        collection: 'seo-report-results',
        depth: 0, limit: 1000, overrideAccess: true,
        page, sort: 'url', where: { run: { equals: runID } },
      })
      resultRows.push(...result.docs.map((row) => normalizeRow(row as unknown as Record<string, unknown>)))
      hasNextPage = result.hasNextPage
      page += 1
    }
    rows = flattenSeoIssues(resultRows).sort((a, b) => {
      const severityDifference = (issueSeverityOrder[String(a.severity)] ?? 99) - (issueSeverityOrder[String(b.severity)] ?? 99)
      return severityDifference || String(a.url).localeCompare(String(b.url)) || String(a.type).localeCompare(String(b.type))
    })
  } else if (!isEvaluation) {
    const result = await payload.find({
      collection: source === 'seoResults' ? 'seo-report-results' : 'seo-opportunities',
      depth: 0, limit: 1000, overrideAccess: true, pagination: false,
      sort: source === 'seoResults' ? 'url' : 'severity', where: { run: { equals: runID } },
    })
    rows = result.docs.map((row) => normalizeRow(row as unknown as Record<string, unknown>))
  }

  if (isEvaluation) {
    const run = await payload.findByID({ collection: 'seo-report-runs', depth: 1, id: runID, overrideAccess: true })
    const result = await payload.find({ collection: 'seo-report-results', depth: 0, limit: 10000, pagination: false, overrideAccess: true, where: { run: { equals: runID } } })
    const opportunities = await payload.find({ collection: 'seo-opportunities', depth: 0, limit: 10000, pagination: false, overrideAccess: true, where: { run: { equals: runID } } })
    const evaluation = buildSeoEvaluation(result.docs as never[], opportunities.docs as never[])
    return <section className="container" id={id ? `block-${id}` : undefined}>
      {title && <h2 className="mb-3 font-[family:var(--font-domine)] text-3xl font-bold text-[#181612] dark:text-[#f5f0e6]">{title}</h2>}
      {description && <p className="mb-6 max-w-[48rem] text-[#45352a] dark:text-[#d0c8bc]">{description}</p>}
      <SeoEvaluationView evaluation={(run as { evaluation?: SeoEvaluation }).evaluation || evaluation} aiSummary={(run as { aiSummary?: unknown }).aiSummary} homepageScreenshot={(run as { homepageScreenshot?: unknown }).homepageScreenshot} showHomepagePreview={showHomepagePreview !== false} />
    </section>
  }

  return <section className="container" id={id ? `block-${id}` : undefined}>
    {title && <h2 className="mb-3 font-[family:var(--font-domine)] text-3xl font-bold text-[#181612] dark:text-[#f5f0e6]">{title}</h2>}
    {description && <p className="mb-6 max-w-[48rem] text-[#45352a] dark:text-[#d0c8bc]">{description}</p>}
    <ReportingTable columns={displayColumns} pageSize={Number(pageSize) || 10} rows={rows} />
  </section>
}

const SeoEvaluationView: React.FC<{ evaluation: SeoEvaluation; aiSummary?: unknown; homepageScreenshot?: unknown; showHomepagePreview: boolean }> = ({ evaluation, aiSummary, homepageScreenshot, showHomepagePreview }) => {
  type AiView = { overview?: string; fixes?: Array<{ id: string; title: string; rationale: string }>; easyWins?: Array<{ id: string; title: string; rationale: string }> }
  const ai = aiSummary && typeof aiSummary === 'object' ? aiSummary as AiView : undefined
  const renderItems = (items: SeoEvaluation['fixes'], aiItems?: AiView['fixes']) => items.map((item) => {
    const narrative = aiItems?.find((candidate) => candidate.id === item.id)
    return <li key={item.id} className="border-t border-[#c8c2b8] py-3 dark:border-[#5a5147]"><strong>{narrative?.title || item.title}</strong><p className="text-sm text-[#45352a] dark:text-[#d0c8bc]">{narrative?.rationale || item.recommendation} ({item.detail})</p></li>
  })
  const screenshot = homepageScreenshot && typeof homepageScreenshot === 'object' ? homepageScreenshot as { url?: string; alt?: string | null } : undefined
  return <div className="space-y-6 text-[#181612] dark:text-[#f5f0e6]">
    {showHomepagePreview && screenshot?.url && <figure className="max-w-5xl overflow-hidden rounded-xl border border-[#b8afa4] bg-[#e8e3da] shadow-[0_18px_45px_rgba(39,31,24,0.12)] dark:border-[#5a5147] dark:bg-[#25211c] dark:shadow-[0_18px_45px_rgba(0,0,0,0.28)]">
      <div className="border-b border-[#b8afa4] bg-[#d9d2c8] px-3 py-2 dark:border-[#5a5147] dark:bg-[#332d26]" aria-hidden="true">
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-[#b86b5c]" />
            <span className="h-2.5 w-2.5 rounded-full bg-[#c39b52]" />
            <span className="h-2.5 w-2.5 rounded-full bg-[#739477]" />
          </div>
          <div className="flex items-center gap-2 text-lg leading-none text-[#76695d] dark:text-[#aa9d8e]">
            <span aria-hidden="true">‹</span><span aria-hidden="true" className="opacity-40">›</span><span aria-hidden="true" className="text-base">↻</span>
          </div>
          <div className="flex min-w-0 flex-1 items-center gap-2 rounded-lg border border-[#c4baae] bg-[#f0ece5] px-3 py-1.5 text-[11px] text-[#6a5a4d] shadow-inner dark:border-[#5a5147] dark:bg-[#25211c] dark:text-[#b8aa9b]">
            <span className="text-[10px]">⌕</span>
            <span className="truncate">{screenshot.alt || 'Homepage preview'}</span>
          </div>
          <span className="text-lg leading-none text-[#76695d] dark:text-[#aa9d8e]">⋯</span>
        </div>
      </div>
      <div className="aspect-[16/10] overflow-y-auto overscroll-contain bg-white [scrollbar-color:#a79d91_transparent] dark:bg-[#171411] dark:[scrollbar-color:#6e6256_transparent]"><img className="block h-auto w-full" src={screenshot.url} alt={screenshot.alt || 'Homepage preview'} /></div>
      <figcaption className="border-t border-[#b8afa4] px-3 py-2 text-xs text-[#45352a] dark:border-[#5a5147] dark:text-[#d0c8bc]">Homepage preview · scroll to explore the full page</figcaption>
    </figure>}
    <div><p className="text-2xl font-bold">{evaluation.statusLabel}</p><p className="text-sm text-[#45352a] dark:text-[#d0c8bc]">{evaluation.scannedPages} pages scanned · {evaluation.passedPages} passed · {evaluation.warningPages} warnings · {evaluation.criticalPages} critical · {evaluation.failedPages} failed</p></div>{ai?.overview && <p className="rounded-sm border border-[#c8c2b8] bg-[#f0ece5] p-4 dark:border-[#5a5147] dark:bg-[#2b261f] dark:text-[#f5f0e6]">{ai.overview}</p>}<div className="grid gap-6 md:grid-cols-2"><div><h3 className="mb-2 text-xl font-bold">Fix first</h3><ul>{renderItems(evaluation.fixes, ai?.fixes)}</ul>{!evaluation.fixes.length && <p>No high-priority fixes found.</p>}</div><div><h3 className="mb-2 text-xl font-bold">Easy wins</h3><ul>{renderItems(evaluation.easyWins, ai?.easyWins)}</ul>{!evaluation.easyWins.length && <p>No easy wins found.</p>}</div></div></div>
}
