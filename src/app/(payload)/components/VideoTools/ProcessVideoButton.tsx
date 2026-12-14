'use client'

import { Button, useDocumentInfo } from '@payloadcms/ui'
import type { BeforeDocumentControlsClientProps } from 'payload'
import { useState } from 'react'
import { toast } from 'sonner'

export function ProcessVideoButton(_props: BeforeDocumentControlsClientProps) {
  const { id, collectionSlug } = useDocumentInfo()
  const [busy, setBusy] = useState(false)
  if (collectionSlug !== 'video-processing-runs' || !id) return null
  return <Button buttonStyle="primary" disabled={busy} onClick={async () => {
    setBusy(true)
    try {
      const response = await fetch(`/api/video-processing-runs/${id}/process`, { method: 'POST', credentials: 'include' })
      const body = await response.json() as { error?: string }
      if (!response.ok) throw new Error(body.error || 'Unable to queue video processing.')
      await fetch('/api/jobs/run', { credentials: 'include' }).catch(() => {
        // The video job remains queued if the runner is unavailable.
      })
      toast.success('Video processing queued. Progress will appear on this record.')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Unable to queue video processing.')
    } finally { setBusy(false) }
  }}>{busy ? 'Queuing…' : 'Process video'}</Button>
}
