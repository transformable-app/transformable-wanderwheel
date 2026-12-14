import type { Payload, PayloadRequest } from 'payload'

import { getServerSideURL } from '@/utilities/getURL'
import type { AiNarrative } from './aiNarrative'
import type { SeoEvaluation } from './evaluation'

type Relationship = string | { id?: string; slug?: string; relationTo?: string; value?: string } | null | undefined
type Subscription = { enabled?: boolean; report?: Relationship; reportPage?: Relationship }

const relationshipID = (value: Relationship): string | undefined => {
  if (typeof value === 'string') return value
  if (value && typeof value === 'object') return value.id || value.value
  return undefined
}

const relationshipSlug = (value: Relationship): string | undefined => {
  if (value && typeof value === 'object' && typeof value.slug === 'string') return value.slug
  return undefined
}

export type ReportEmailDelivery = { sent: number; skipped: number; failed: number }

export async function deliverSeoReportEmails({
  payload,
  req,
  reportID,
  reportName,
  siteUrl,
  evaluation,
  aiSummary,
}: {
  payload: Payload
  req: PayloadRequest
  reportID: string
  reportName: string
  siteUrl: string
  evaluation: SeoEvaluation
  aiSummary: AiNarrative | null
}): Promise<ReportEmailDelivery> {
  const delivery: ReportEmailDelivery = { sent: 0, skipped: 0, failed: 0 }
  const users = await payload.find({ collection: 'users', depth: 1, limit: 10000, pagination: false, overrideAccess: true, req })
  for (const user of users.docs as Array<{ id: string; email?: string; name?: string | null; seoReportSubscriptions?: Subscription[] }>) {
    const subscription = (user.seoReportSubscriptions || []).find((candidate) => candidate.enabled !== false && relationshipID(candidate.report) === reportID)
    if (subscription) {
      if (!user.email) { delivery.skipped += 1; continue }
      let pageURL: string | undefined
      const pageID = relationshipID(subscription.reportPage)
      if (pageID) {
        try {
          const page = await payload.findByID({ collection: 'pages', id: pageID, depth: 0, user: user as never, overrideAccess: false, req })
          const slug = relationshipSlug(page as never) || (page as { slug?: string }).slug
          if (slug) pageURL = new URL(slug === 'home' ? '/' : `/${slug}`, getServerSideURL()).href
        } catch {
          payload.logger.warn(`SEO report page link omitted for user ${user.id}: recipient cannot access page ${pageID}`)
        }
      }
      const text = [
        `SEO report: ${reportName}`,
        `Scanned site: ${siteUrl}`,
        `Overall status: ${evaluation.statusLabel}`,
        `Pages scanned: ${evaluation.scannedPages}`,
        '',
        aiSummary?.overview || 'The latest SEO scan is ready for review.',
        '',
        'Fix first:',
        ...(aiSummary?.fixes?.length ? aiSummary.fixes.map((item) => `- ${item.title}: ${item.rationale}`) : evaluation.fixes.map((item) => `- ${item.title}: ${item.recommendation}`)),
        '',
        'Easy wins:',
        ...(aiSummary?.easyWins?.length ? aiSummary.easyWins.map((item) => `- ${item.title}: ${item.rationale}`) : evaluation.easyWins.map((item) => `- ${item.title}: ${item.recommendation}`)),
        ...(pageURL ? ['', `Review the full report: ${pageURL}`] : []),
      ].join('\n')
      try {
        await payload.sendEmail({ to: user.email, subject: `SEO report ready: ${reportName}`, text })
        delivery.sent += 1
      } catch (error) {
        delivery.failed += 1
        payload.logger.warn(`SEO report email failed for user ${user.id}: ${error instanceof Error ? error.message : String(error)}`)
      }
    }
  }
  return delivery
}
