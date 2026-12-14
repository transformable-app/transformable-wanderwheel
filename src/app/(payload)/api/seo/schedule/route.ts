import { NextResponse } from 'next/server'
import { getPayload } from 'payload'
import config from '@payload-config'
import { isCronDue } from '@/lib/seo/isCronDue'

export const dynamic = 'force-dynamic'
export const revalidate = 0

const intervalMs: Record<string, number> = {
  daily: 24 * 60 * 60 * 1000,
  weekly: 7 * 24 * 60 * 60 * 1000,
  monthly: 30 * 24 * 60 * 60 * 1000,
}

export async function POST(request: Request) {
  const cronSecret = process.env.CRON_SECRET
  const authorization = request.headers.get('authorization')
  if (!cronSecret || authorization !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const payload = await getPayload({ config })
  const req = { user: null, payload, headers: request.headers, cookies: new Map(), locale: null, hostname: null, context: {} } as any
  const settings = await payload.findGlobal({ slug: 'seo-settings', depth: 0, overrideAccess: true, req })
  const cadence = settings.scanInterval || 'disabled'
  const interval = intervalMs[cadence]
  if (!interval) return NextResponse.json({ queued: 0, reason: 'SEO scheduling is disabled' })

  const lastScheduled = settings.lastScheduledRun ? new Date(settings.lastScheduledRun).getTime() : 0
  const globalDue = !lastScheduled || Date.now() - lastScheduled >= interval

  const reportResult = await payload.find({
    collection: 'seo-reports',
    depth: 0,
    limit: 1000,
    pagination: false,
    overrideAccess: true,
    req,
    where: { and: [{ enabled: { equals: true } }, { runMode: { equals: 'scheduled' } }] },
  })
  const reports = reportResult.docs.filter((report: any) => report.schedule?.cron
    ? isCronDue(report.schedule.cron, new Date(), report.lastRunAt, report.schedule.timezone || 'UTC')
    : globalDue)
  const jobs = await Promise.all(reports.map((report) => payload.jobs.queue({
    task: 'runSeoScan',
    input: { reportID: report.id, triggeredBy: 'scheduled' },
    overrideAccess: true,
    req,
  })))
  const run = jobs.length > 0
    ? await payload.jobs.run({ allQueues: false, limit: jobs.length, overrideAccess: true, req, silent: true })
    : undefined
  if (jobs.length > 0) await payload.updateGlobal({ slug: 'seo-settings', data: { lastScheduledRun: new Date().toISOString() }, overrideAccess: true, req })
  return NextResponse.json({ queued: jobs.length, jobs: jobs.map((job) => job.id), run })
}
