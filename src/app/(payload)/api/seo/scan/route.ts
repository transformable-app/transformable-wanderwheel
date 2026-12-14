import { NextResponse } from 'next/server'
import { getPayload } from 'payload'
import config from '@payload-config'

export const dynamic = 'force-dynamic'
export const revalidate = 0

export async function POST(request: Request) {
  try {
    const payload = await getPayload({ config })

    const body = await request.json()
    const { reportId } = body as { reportId?: string }

    if (!reportId) {
      return NextResponse.json(
        { error: 'reportId is required' },
        { status: 400 },
      )
    }

    const report = await payload.findByID({
      collection: 'seo-reports',
      id: reportId,
      depth: 0,
      overrideAccess: true,
      req: {
        user: null,
        payload,
        headers: request.headers,
        cookies: new Map(),
        locale: null,
        hostname: null,
        context: {},
      } as any,
    })

    if (!report.enabled) {
      return NextResponse.json(
        { error: 'This SEO report is disabled' },
        { status: 400 },
      )
    }

    const jobResult = await payload.jobs.queue({
      task: 'runSeoScan',
      input: {
        reportID: reportId,
        triggeredBy: 'api',
        triggeredByUser: undefined,
      },
      overrideAccess: true,
      req: {
        user: null,
        payload,
        headers: request.headers,
        cookies: new Map(),
        locale: null,
        hostname: null,
        context: {},
      } as any,
    })

    return NextResponse.json({
      jobId: jobResult.id,
      reportId: 'pending',
      message: 'SEO scan job queued successfully',
    })
  } catch (error) {
    console.error('SEO scan endpoint error:', error)
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Unknown error' },
      { status: 500 },
    )
  }
}
