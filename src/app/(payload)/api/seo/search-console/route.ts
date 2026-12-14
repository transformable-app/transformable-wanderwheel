import { NextResponse } from 'next/server'
import { getPayload } from 'payload'
import config from '@payload-config'
import { fetchSearchConsoleSummary } from '@/lib/seo/searchConsole'

export async function POST(request: Request) {
  const secret = process.env.CRON_SECRET
  if (!secret || request.headers.get('authorization') !== `Bearer ${secret}`) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const payload = await getPayload({ config })
  const req = { user: null, payload, headers: request.headers, cookies: new Map(), locale: null, hostname: null, context: {} } as any
  const settings = await payload.findGlobal({ slug: 'seo-settings', depth: 0, overrideAccess: true, req })
  if (!settings.searchConsoleEnabled || !settings.searchConsoleSiteUrl) return NextResponse.json({ updated: 0, reason: 'Search Console is disabled or unconfigured' })
  const end = new Date()
  const start = new Date(end.getTime() - 28 * 86400000)
  const summary = await fetchSearchConsoleSummary(settings.searchConsoleSiteUrl, start.toISOString().slice(0, 10), end.toISOString().slice(0, 10))
  const reports = await payload.find({ collection: 'seo-reports', depth: 0, limit: 1000, pagination: false, overrideAccess: true, req, where: { siteUrl: { equals: settings.searchConsoleSiteUrl } } })
  for (const report of reports.docs) await payload.update({ collection: 'seo-reports', id: report.id, data: { searchConsoleSummary: summary }, overrideAccess: true, req })
  return NextResponse.json({ updated: reports.docs.length, summary })
}
