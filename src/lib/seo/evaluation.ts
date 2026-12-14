import type { SeoIssue } from './issueGenerator'

export type EvaluationItem = {
  id: string
  title: string
  detail: string
  recommendation: string
  severity: 'critical' | 'warning' | 'info'
  affectedPages: number
  url?: string
}

export type SeoEvaluation = {
  status: 'healthy' | 'needs-improvement' | 'needs-attention' | 'incomplete'
  statusLabel: string
  scannedPages: number
  passedPages: number
  warningPages: number
  criticalPages: number
  failedPages: number
  fixes: EvaluationItem[]
  easyWins: EvaluationItem[]
}

type Result = {
  id?: string
  url: string
  status?: string
  issues?: SeoIssue[] | null
}

type Opportunity = {
  id?: string
  url: string
  type?: string
  severity?: 'critical' | 'warning' | 'info'
  summary?: string
  recommendation?: string
  status?: string
}

const severityRank: Record<string, number> = { critical: 0, warning: 1, info: 2 }
const easyWinTypes = new Set(['metadata', 'canonical', 'schema', 'orphaned', 'freshness'])
const issueOpportunityType: Record<string, string> = {
  'missing-title': 'metadata', 'title-too-long': 'metadata', 'title-too-short': 'metadata',
  'missing-meta-description': 'metadata', 'meta-description-too-long': 'metadata', 'meta-description-too-short': 'metadata',
  'missing-canonical': 'canonical', 'invalid-canonical': 'canonical',
  'missing-schema-org': 'schema', 'schema-without-type': 'schema',
}

export function buildSeoEvaluation(results: Result[], opportunities: Opportunity[] = []): SeoEvaluation {
  const issueGroups = new Map<string, { issue: SeoIssue; urls: Set<string> }>()
  for (const result of results) {
    for (const issue of result.issues ?? []) {
      if (!issue?.type) continue
      const group = issueGroups.get(issue.type) ?? { issue, urls: new Set<string>() }
      group.urls.add(result.url)
      issueGroups.set(issue.type, group)
    }
  }

  const fixes = [...issueGroups.values()]
    .map(({ issue, urls }) => ({
      id: `issue:${issue.type}`,
      title: issue.message,
      detail: `${urls.size} page${urls.size === 1 ? '' : 's'} affected`,
      recommendation: issue.suggestion,
      severity: issue.severity,
      affectedPages: urls.size,
      url: [...urls].sort()[0],
    }))
    .sort((a, b) => severityRank[a.severity] - severityRank[b.severity] || b.affectedPages - a.affectedPages || a.id.localeCompare(b.id))
    .slice(0, 3)

  const fixTypes = new Set(fixes.map((item) => issueOpportunityType[item.id.replace('issue:', '')] || item.id.replace('issue:', '')))
  const opportunityGroups = new Map<string, { opportunity: Opportunity; urls: Set<string> }>()
  for (const opportunity of opportunities) {
    if (opportunity.status === 'resolved' || !opportunity.type || !easyWinTypes.has(opportunity.type)) continue
    const group = opportunityGroups.get(opportunity.type) ?? { opportunity, urls: new Set<string>() }
    group.urls.add(opportunity.url)
    opportunityGroups.set(opportunity.type, group)
  }
  const easyWins = [...opportunityGroups.entries()]
    .filter(([type]) => !fixTypes.has(type))
    .map(([type, { opportunity, urls }]) => ({
      id: `opportunity:${type}`,
      title: opportunity.summary || type,
      detail: `${urls.size} page${urls.size === 1 ? '' : 's'} affected`,
      recommendation: opportunity.recommendation || 'Review this opportunity and apply the suggested improvement.',
      severity: opportunity.severity || 'info',
      affectedPages: urls.size,
      url: [...urls].sort()[0],
    }))
    .sort((a, b) => severityRank[a.severity] - severityRank[b.severity] || b.affectedPages - a.affectedPages || a.id.localeCompare(b.id))
    .slice(0, 3)

  const counts = results.reduce((summary, result) => {
    summary.scannedPages += 1
    if (result.status === 'error') summary.failedPages += 1
    else if (result.status === 'critical') summary.criticalPages += 1
    else if (result.status === 'warning') summary.warningPages += 1
    else summary.passedPages += 1
    return summary
  }, { scannedPages: 0, passedPages: 0, warningPages: 0, criticalPages: 0, failedPages: 0 })
  const incomplete = counts.failedPages > 0 && counts.passedPages + counts.warningPages + counts.criticalPages === 0
  const status = incomplete ? 'incomplete' : counts.failedPages > 0 || counts.criticalPages > 0 ? 'needs-attention' : counts.warningPages > 0 ? 'needs-improvement' : 'healthy'
  return {
    ...counts,
    status,
    statusLabel: { healthy: 'Looking good', 'needs-improvement': 'Needs improvement', 'needs-attention': 'Needs attention', incomplete: 'Scan incomplete' }[status],
    fixes,
    easyWins,
  }
}
