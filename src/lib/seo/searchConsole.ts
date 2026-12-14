export const fetchSearchConsoleSummary = async (siteUrl: string, startDate: string, endDate: string) => {
  const token = process.env.SEARCH_CONSOLE_ACCESS_TOKEN
  if (!token) throw new Error('SEARCH_CONSOLE_ACCESS_TOKEN is not configured')
  const response = await fetch(`https://searchconsole.googleapis.com/webmasters/v3/sites/${encodeURIComponent(siteUrl)}/searchAnalytics/query`, {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify({ startDate, endDate, dimensions: ['query'], rowLimit: 1000 }),
  })
  if (!response.ok) throw new Error(`Search Console request failed (${response.status})`)
  const data = await response.json() as { rows?: Array<{ keys?: string[]; clicks?: number; impressions?: number; ctr?: number; position?: number }> }
  const rows = data.rows || []
  const clicks = rows.reduce((sum, row) => sum + (row.clicks || 0), 0)
  const impressions = rows.reduce((sum, row) => sum + (row.impressions || 0), 0)
  const weightedPosition = rows.reduce((sum, row) => sum + (row.position || 0) * (row.impressions || 0), 0)
  return { clicks, impressions, queries: rows.length, averageCtr: impressions ? clicks / impressions : 0, averagePosition: impressions ? weightedPosition / impressions : 0, fetchedAt: new Date().toISOString() }
}
