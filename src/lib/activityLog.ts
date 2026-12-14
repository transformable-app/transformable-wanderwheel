import type { PayloadRequest } from 'payload'

const SENSITIVE = /password|token|secret|api[-_]?key|authorization|cookie/i

export type ActivityEvent = {
  event: string
  outcome?: 'success' | 'failure'
  source?: 'payload' | 'admin' | 'api' | 'job' | 'system'
  actor?: string | number
  actorEmail?: string
  targetCollection?: string
  targetId?: string | number
  targetLabel?: string
  error?: string
  metadata?: Record<string, unknown>
}

const redact = (value: unknown): unknown => {
  if (Array.isArray(value)) return value.map(redact)
  if (!value || typeof value !== 'object') return value

  return Object.fromEntries(
    Object.entries(value).map(([key, entry]) => [key, SENSITIVE.test(key) ? '[REDACTED]' : redact(entry)]),
  )
}

export const recordActivity = async (req: PayloadRequest | undefined, event: ActivityEvent) => {
  if (!req?.payload || req.context?.skipActivityLog) return

  const user = req.user as { id?: string | number; email?: string } | undefined
  const headers = req.headers
  const forwardedFor = headers?.get('x-forwarded-for')
  const ip = forwardedFor?.split(',')[0]?.trim() || headers?.get('x-real-ip') || undefined

  await req.payload.create({
    collection: 'activity-log',
    overrideAccess: true,
    context: { ...req.context, skipActivityLog: true },
    req,
    data: {
      occurredAt: new Date().toISOString(),
      event: event.event,
      outcome: event.outcome || 'success',
      source: event.source || 'payload',
      actor: event.actor == null ? (user?.id == null ? undefined : String(user.id)) : String(event.actor),
      actorEmail: event.actorEmail ?? user?.email,
      targetCollection: event.targetCollection,
      targetId: event.targetId == null ? undefined : String(event.targetId),
      targetLabel: event.targetLabel,
      requestMethod: req.method,
      requestPath: req.url,
      ip,
      userAgent: headers?.get('user-agent') || undefined,
      error: event.error,
      metadata: redact(event.metadata) as Record<string, unknown> | undefined,
    },
  })
}
