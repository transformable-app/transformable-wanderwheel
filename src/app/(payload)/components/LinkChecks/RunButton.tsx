'use client'

import { Button, useDocumentInfo, useForm, useFormFields } from '@payloadcms/ui'
import { useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'

import type { BeforeDocumentControlsClientProps } from 'payload'

import './RunButton.scss'

const TERMINAL_STATUSES = new Set(['passed', 'failed', 'errored'])
const POLL_INTERVAL_MS = 2000
const POLL_TIMEOUT_MS = 5 * 60 * 1000

type LinkCheckDoc = {
  lastBrokenCount?: number | null
  lastCheckedCount?: number | null
  lastRunAt?: string | null
  lastStatus?: string | null
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

const waitForLinkCheckCompletion = async ({
  baselineLastRunAt,
  checkId,
  shouldContinue = () => true,
}: {
  baselineLastRunAt?: string | null
  checkId: string
  shouldContinue?: () => boolean
}): Promise<LinkCheckDoc> => {
  const deadline = Date.now() + POLL_TIMEOUT_MS

  while (shouldContinue() && Date.now() < deadline) {
    await sleep(POLL_INTERVAL_MS)

    const response = await fetch(`/api/link-checks/${checkId}?depth=0`, {
      credentials: 'include',
    })

    if (!response.ok) continue

    const doc = (await response.json()) as LinkCheckDoc
    const status = doc.lastStatus ?? undefined

    if (!status || !TERMINAL_STATUSES.has(status)) continue

    if (baselineLastRunAt === undefined) {
      return doc
    }

    if (doc.lastRunAt && doc.lastRunAt !== baselineLastRunAt) {
      return doc
    }
  }

  throw new Error('Timed out waiting for link check to finish')
}

const getCompletionToast = (doc: LinkCheckDoc): string => {
  const checkedCount = doc.lastCheckedCount ?? 0
  const brokenCount = doc.lastBrokenCount ?? 0

  switch (doc.lastStatus) {
    case 'passed':
      return `Link check passed. ${checkedCount} link${checkedCount === 1 ? '' : 's'} checked.`
    case 'failed':
      return `Link check failed. ${brokenCount} broken link${brokenCount === 1 ? '' : 's'} found.`
    case 'errored':
      return 'Link check errored. See the latest run for details.'
    default:
      return 'Link check finished.'
  }
}

export function RunLinkCheckButton(_props: BeforeDocumentControlsClientProps) {
  const { id, setData } = useDocumentInfo()
  const { reset } = useForm()
  const [isRunning, setIsRunning] = useState(false)
  const pollSessionRef = useRef(0)

  const { enabled, lastRunAt, lastStatus } = useFormFields(([fields]) => ({
    enabled: fields.enabled?.value as boolean | undefined,
    lastRunAt: fields.lastRunAt?.value as string | undefined,
    lastStatus: fields.lastStatus?.value as string | undefined,
  }))

  const refreshFormWithResult = async (doc: LinkCheckDoc) => {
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
    const doc = await waitForLinkCheckCompletion({
      baselineLastRunAt,
      checkId: String(id),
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
          error instanceof Error ? error.message : 'Failed while waiting for link check',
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
      const runResponse = await fetch(`/api/link-checks/${id}/run`, {
        method: 'POST',
      })

      if (!runResponse.ok) {
        const error = await runResponse.json().catch(() => ({ message: 'Unknown error' }))
        throw new Error(error.message || 'Failed to queue link check')
      }

      await fetch('/api/jobs/run', { credentials: 'include' }).catch(() => {
        // Runner may still be busy from a previous check; the job remains queued.
      })

      await runCompletionFlow({ baselineLastRunAt, sessionId })
    } catch (error) {
      if (pollSessionRef.current !== sessionId) return

      toast.error(
        `Failed to run link check: ${error instanceof Error ? error.message : 'Unknown error'}`,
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
        isActive ? <span aria-hidden className="run-link-check-button__spinner" /> : undefined
      }
      iconPosition="left"
      iconStyle="none"
      onClick={handleRun}
      size="small"
      type="button"
    >
      {isActive ? 'Running…' : 'Run Check'}
    </Button>
  )
}
