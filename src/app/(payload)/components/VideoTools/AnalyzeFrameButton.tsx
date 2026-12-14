'use client'

import { Button, useDocumentInfo } from '@payloadcms/ui'
import type { BeforeDocumentControlsClientProps } from 'payload'
import { useState } from 'react'
import { toast } from 'sonner'

export function AnalyzeFrameButton(_props: BeforeDocumentControlsClientProps) {
  const { id, collectionSlug } = useDocumentInfo()
  const [busy, setBusy] = useState(false)
  if (collectionSlug !== 'video-frames' || !id) return null
  return <Button buttonStyle="primary" disabled={busy} onClick={async () => {
    setBusy(true)
    try {
      const response = await fetch(`/api/video-frames/${id}/analyze`, { method: 'POST', credentials: 'include' })
      const body = await response.json() as { error?: string }
      if (!response.ok) throw new Error(body.error || 'Unable to queue frame analysis.')
      toast.success('Frame analysis queued. Results will appear under Frame Analyses.')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Unable to queue frame analysis.')
    } finally { setBusy(false) }
  }}>{busy ? 'Queuing…' : 'Analyze frame'}</Button>
}
