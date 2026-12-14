'use client'

import { Button, useDocumentInfo } from '@payloadcms/ui'
import type { BeforeDocumentControlsClientProps } from 'payload'
import { useState } from 'react'
import { toast } from 'sonner'

export function CreateNarrationButton(_props: BeforeDocumentControlsClientProps) {
  const { id, collectionSlug } = useDocumentInfo()
  const [busy, setBusy] = useState(false)
  if (collectionSlug !== 'video-processing-runs' || !id) return null
  return <Button buttonStyle="secondary" disabled={busy} onClick={async () => {
    setBusy(true)
    try {
      const response = await fetch(`/api/video-processing-runs/${id}/create-narration`, { method: 'POST', credentials: 'include' })
      const body = await response.json() as { error?: string; errors?: Array<{ message?: string }>; narrationID?: string }
      if (!response.ok) throw new Error(body.error || body.errors?.[0]?.message || 'Unable to create narration.')
      window.location.assign(`/admin/collections/video-narrations/${body.narrationID}`)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Unable to create narration.')
      setBusy(false)
    }
  }}>{busy ? 'Creating…' : 'Create narration'}</Button>
}
