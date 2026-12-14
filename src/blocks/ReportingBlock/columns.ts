export type ReportingSource = 'linkChecks' | 'seoResults' | 'seoOpportunities' | 'seoIssues'

export type ReportingColumnField =
  | 'url'
  | 'parent'
  | 'state'
  | 'status'
  | 'statusCode'
  | 'failureReason'
  | 'severity'
  | 'type'
  | 'summary'
  | 'recommendation'
  | 'message'
  | 'titleTag'
  | 'metaDescription'
  | 'performanceScore'
  | 'indexable'
  | 'scannedAt'

export type ReportingColumn = { field: ReportingColumnField; label: string }

type ReportingColumnDefinition = ReportingColumn & { sources: ReportingSource[] }

const definitions: ReportingColumnDefinition[] = [
  { label: 'URL', field: 'url', sources: ['linkChecks', 'seoResults', 'seoOpportunities', 'seoIssues'] },
  { label: 'Parent URL', field: 'parent', sources: ['linkChecks'] },
  { label: 'Link state', field: 'state', sources: ['linkChecks'] },
  { label: 'Status', field: 'status', sources: ['seoResults', 'seoOpportunities'] },
  { label: 'HTTP status', field: 'statusCode', sources: ['seoResults'] },
  { label: 'HTTP status', field: 'status', sources: ['linkChecks'] },
  { label: 'Failure reason', field: 'failureReason', sources: ['linkChecks'] },
  { label: 'Severity', field: 'severity', sources: ['seoOpportunities'] },
  { label: 'Type', field: 'type', sources: ['seoOpportunities'] },
  { label: 'Summary', field: 'summary', sources: ['seoOpportunities'] },
  { label: 'Recommendation', field: 'recommendation', sources: ['seoOpportunities'] },
  { label: 'Issue', field: 'message', sources: ['seoIssues'] },
  { label: 'Title tag', field: 'titleTag', sources: ['seoResults'] },
  { label: 'Meta description', field: 'metaDescription', sources: ['seoResults'] },
  { label: 'Performance score', field: 'performanceScore', sources: ['seoResults'] },
  { label: 'Indexable', field: 'indexable', sources: ['seoResults'] },
  { label: 'Scanned at', field: 'scannedAt', sources: ['seoResults'] },
]

const uniqueOptions = (items: ReportingColumnDefinition[]) =>
  items.filter((definition, index) => items.findIndex((candidate) => candidate.field === definition.field) === index)
    .map(({ label, field }) => ({ label, value: field }))

export const reportingColumnOptions = uniqueOptions(definitions)

export const reportingColumnsBySource: Record<ReportingSource, ReportingColumn[]> = {
  linkChecks: [
    { field: 'url', label: 'URL' },
    { field: 'state', label: 'Link state' },
    { field: 'status', label: 'HTTP status' },
    { field: 'failureReason', label: 'Failure reason' },
  ],
  seoResults: [
    { field: 'url', label: 'URL' },
    { field: 'status', label: 'Status' },
    { field: 'statusCode', label: 'HTTP status' },
    { field: 'performanceScore', label: 'Performance score' },
    { field: 'indexable', label: 'Indexable' },
  ],
  seoOpportunities: [
    { field: 'severity', label: 'Severity' },
    { field: 'type', label: 'Type' },
    { field: 'url', label: 'URL' },
    { field: 'summary', label: 'Summary' },
    { field: 'recommendation', label: 'Recommendation' },
  ],
  seoIssues: [
    { field: 'severity', label: 'Severity' },
    { field: 'type', label: 'Type' },
    { field: 'url', label: 'URL' },
    { field: 'message', label: 'Issue' },
    { field: 'recommendation', label: 'Recommendation' },
  ],
}

export const getReportingColumnOptions = (source: ReportingSource) =>
  uniqueOptions(definitions.filter((definition) => definition.sources.includes(source)))

export const getDefaultReportingColumns = (source: ReportingSource): ReportingColumn[] =>
  reportingColumnsBySource[source].map((column) => ({ ...column }))

export const isReportingSource = (value: unknown): value is ReportingSource =>
  value === 'linkChecks' || value === 'seoResults' || value === 'seoOpportunities' || value === 'seoIssues'

export const isReportingColumnAllowed = (source: ReportingSource, field: unknown) =>
  getReportingColumnOptions(source).some((option) => option.value === field)
