'use client'

import { Button, useDocumentInfo, useForm, useFormFields } from '@payloadcms/ui'
import { useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'

import type { BeforeDocumentControlsClientProps } from 'payload'

import './RunButton.scss'

const TERMINAL_STATUSES = new Set(['completed', 'failed', 'errored'])
const POLL_INTERVAL_MS = 3000
const POLL_TIMEOUT_MS = 60 * 60 * 1000

type SeoReportDoc = {
  lastFailedCount?: number | null
  lastRunAt?: string | null
  lastScannedCount?: number | null
  lastStatus?: string | null
  lastWarningCount?: number | null
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

const waitForSeoReportCompletion = async ({
  baselineLastRunAt,
  reportId,
  shouldContinue = () => true,
}: {
  baselineLastRunAt?: string | null
  reportId: string
  shouldContinue?: () => boolean
}): Promise<SeoReportDoc> => {
  const deadline = Date.now() + POLL_TIMEOUT_MS

  while (shouldContinue() && Date.now() < deadline) {
    await sleep(POLL_INTERVAL_MS)

    const response = await fetch(`/api/seo-reports/${reportId}?depth=0`, {
      credentials: 'include',
    })

    if (!response.ok) continue

    const doc = (await response.json()) as SeoReportDoc
    const status = doc.lastStatus ?? undefined

    if (!status || !TERMINAL_STATUSES.has(status)) continue

    if (baselineLastRunAt === undefined) {
      return doc
    }

    if (doc.lastRunAt && doc.lastRunAt !== baselineLastRunAt) {
      return doc
    }
  }

  throw new Error('Timed out waiting for SEO report to finish')
}

const getCompletionToast = (doc: SeoReportDoc): string => {
  const scannedCount = doc.lastScannedCount ?? 0
  const failedCount = doc.lastFailedCount ?? 0
  const warningCount = doc.lastWarningCount ?? 0

  switch (doc.lastStatus) {
    case 'completed':
      if (failedCount > 0) {
        return `SEO report completed with ${failedCount} failed page${failedCount === 1 ? '' : 's'} out of ${scannedCount} scanned.`
      }

      if (warningCount > 0) {
        return `SEO report completed. ${scannedCount} page${scannedCount === 1 ? '' : 's'} scanned with ${warningCount} warning${warningCount === 1 ? '' : 's'}.`
      }

      return `SEO report completed. ${scannedCount} page${scannedCount === 1 ? '' : 's'} scanned.`
    case 'failed':
      return `SEO report failed. ${failedCount} page${failedCount === 1 ? '' : 's'} could not be scanned.`
    case 'errored':
      return 'SEO report errored. See the latest run for details.'
    default:
      return 'SEO report finished.'
  }
}

export function RunSeoReportButton(_props: BeforeDocumentControlsClientProps) {
  const { id, setData } = useDocumentInfo()
  const { reset } = useForm()
  const [isRunning, setIsRunning] = useState(false)
  const pollSessionRef = useRef(0)

  const { enabled, lastRunAt, lastStatus } = useFormFields(([fields]) => ({
    enabled: fields.enabled?.value as boolean | undefined,
    lastRunAt: fields.lastRunAt?.value as string | undefined,
    lastStatus: fields.lastStatus?.value as string | undefined,
  }))

  const refreshFormWithResult = async (doc: SeoReportDoc) => {
    await reset(doc)
    setData(doc)
  }

  const runCompletionFlow = async ({
    baselineLastRunAt,
    sessionId,
  }: {
    baselineLastRunAt?: string | null
    sessionId: number
  }) => {
    const doc = await waitForSeoReportCompletion({
      baselineLastRunAt,
      reportId: String(id),
      shouldContinue: () => pollSessionRef.current === sessionId,
    })

    if (pollSessionRef.current !== sessionId) return

    await refreshFormWithResult(doc)
    toast.success(getCompletionToast(doc))
  }

  useEffect(() => {
    if (!id) return
    if (lastStatus !== 'running' && lastStatus !== 'queued') return

    const sessionId = ++pollSessionRef.current
    setIsRunning(true)

    void runCompletionFlow({ sessionId })
      .catch((error) => {
        if (pollSessionRef.current !== sessionId) return

        toast.error(
          error instanceof Error ? error.message : 'Failed while waiting for SEO report',
        )
      })
      .finally(() => {
        if (pollSessionRef.current === sessionId) {
          setIsRunning(false)
        }
      })

    return () => {
      if (pollSessionRef.current === sessionId) {
        pollSessionRef.current++
      }
    }
  }, [id, lastStatus])

  const handleRun = async () => {
    if (!id || isRunning) return

    const sessionId = ++pollSessionRef.current
    const baselineLastRunAt = lastRunAt ?? null

    setIsRunning(true)

    try {
      const runResponse = await fetch(`/api/seo-reports/${id}/run`, {
        method: 'POST',
      })

      if (!runResponse.ok) {
        const error = await runResponse.json().catch(() => ({ message: 'Unknown error' }))
        throw new Error(error.message || 'Failed to queue SEO report')
      }

      await fetch('/api/jobs/run', { credentials: 'include' }).catch(() => {
        // Runner may still be busy from a previous job; the job remains queued.
      })

      await runCompletionFlow({ baselineLastRunAt, sessionId })
    } catch (error) {
      if (pollSessionRef.current !== sessionId) return

      toast.error(
        `Failed to run SEO report: ${error instanceof Error ? error.message : 'Unknown error'}`,
      )
    } finally {
      if (pollSessionRef.current === sessionId) {
        setIsRunning(false)
      }
    }
  }

  if (!id) return null

  const isActive = isRunning || lastStatus === 'running' || lastStatus === 'queued'
  const isDisabled = enabled === false || isActive

  return (
    <Button
      buttonStyle="secondary"
      disabled={isDisabled}
      icon={
        isActive ? <span aria-hidden className="run-seo-report-button__spinner" /> : undefined
      }
      iconPosition="left"
      iconStyle="none"
      onClick={handleRun}
      size="small"
      type="button"
    >
      {isActive ? 'Running…' : 'Run Report'}
    </Button>
  )
}
