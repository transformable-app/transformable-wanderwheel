'use client'

import { Button, useDocumentInfo, useFormFields } from '@payloadcms/ui'
import type { BeforeDocumentControlsClientProps } from 'payload'
import { useState } from 'react'
import { toast } from 'sonner'

export function AnalyzeFramesButton(_props: BeforeDocumentControlsClientProps) {
  const { id, collectionSlug } = useDocumentInfo()
  const [busy, setBusy] = useState(false)
  const { status, extractedFrames } = useFormFields(([fields]) => ({
    status: String(fields.status?.value || ''),
    extractedFrames: Number(fields.extractedFrames?.value || 0),
  }))
  if (collectionSlug !== 'video-processing-runs' || !id) return null

  return <Button buttonStyle="secondary" disabled={busy || status !== 'completed' || extractedFrames < 1} onClick={async () => {
    setBusy(true)
    try {
      const response = await fetch(`/api/video-processing-runs/${id}/analyze-frames`, { method: 'POST', credentials: 'include' })
      const body = await response.json() as { error?: string; queued?: number; skipped?: number; total?: number }
      if (!response.ok) throw new Error(body.error || 'Unable to queue frame analyses.')
      const runResponse = await fetch('/api/jobs/run', { credentials: 'include' }).catch(() => null)
      if (runResponse && !runResponse.ok) {
        toast.warning(`${body.queued || 0} frame analyses queued; the job runner did not start.`)
      } else if (body.queued === 0) {
        toast.info('All frames already have an analysis or an analysis in progress.')
      } else {
        toast.success(`${body.queued || 0} frame analyses queued${body.skipped ? `; ${body.skipped} already analyzed or in progress` : ''}.`)
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Unable to queue frame analyses.')
    } finally {
      setBusy(false)
    }
  }}>{busy ? 'Queuing…' : 'Analyze frames'}</Button>
}
