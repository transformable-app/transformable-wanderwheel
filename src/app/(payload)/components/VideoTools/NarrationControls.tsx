'use client'

import { Button, useDocumentInfo, useFormFields } from '@payloadcms/ui'
import type { BeforeDocumentControlsClientProps } from 'payload'
import { useState } from 'react'
import { toast } from 'sonner'

type Action = 'generate-script' | 'generate-audio' | 'assemble-audio' | 'render-video'

const labels: Record<Action, string> = {
  'generate-script': 'Generate script',
  'generate-audio': 'Generate all audio',
  'assemble-audio': 'Assemble narration',
  'render-video': 'Render video',
}

export function NarrationControls(_props: BeforeDocumentControlsClientProps) {
  const { id, collectionSlug } = useDocumentInfo()
  const [busy, setBusy] = useState<Action | null>(null)
  const { status, assembledAudio } = useFormFields(([fields]) => ({
    status: String(fields.status?.value || ''),
    assembledAudio: fields.assembledAudio?.value,
  }))
  if (collectionSlug !== 'video-narrations' || !id) return null
  const run = async (action: Action) => {
    setBusy(action)
    try {
      const response = await fetch(`/api/video-narrations/${id}/${action}`, { method: 'POST', credentials: 'include' })
      const body = await response.json() as { error?: string; errors?: Array<{ message?: string }> }
      if (!response.ok) throw new Error(body.error || body.errors?.[0]?.message || 'Unable to queue narration step.')
      await fetch('/api/jobs/run', { credentials: 'include' }).catch(() => {
        // The narration job remains queued if the runner is unavailable.
      })
      toast.success(`${labels[action]} queued.`)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Unable to queue narration step.')
    } finally { setBusy(null) }
  }
  const canGenerateAudio = ['script-review', 'audio-review', 'completed', 'failed'].includes(status)
  const canAssembleAudio = ['audio-review', 'completed'].includes(status)
  return <div className="flex flex-wrap gap-2">
    <Button buttonStyle="secondary" disabled={busy !== null || status !== 'draft'} onClick={() => void run('generate-script')}>{busy === 'generate-script' ? 'Queuing…' : labels['generate-script']}</Button>
    <Button buttonStyle="secondary" disabled={busy !== null || !canGenerateAudio} onClick={() => void run('generate-audio')}>{busy === 'generate-audio' ? 'Queuing…' : labels['generate-audio']}</Button>
    <Button buttonStyle="secondary" disabled={busy !== null || !canAssembleAudio} onClick={() => void run('assemble-audio')}>{busy === 'assemble-audio' ? 'Queuing…' : labels['assemble-audio']}</Button>
    <Button buttonStyle="secondary" disabled={busy !== null || !assembledAudio || status !== 'completed'} onClick={() => void run('render-video')}>{busy === 'render-video' ? 'Queuing…' : labels['render-video']}</Button>
  </div>
}
