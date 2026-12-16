'use client'

import React, { useState } from 'react'
import { Button, useConfig } from '@payloadcms/ui'
import './index.scss'

const baseClass = 'sync-business-profiles-all'

type SyncAllResponse = {
  candidates?: number
  failed?: number
  message?: string
  reason?: string
  skipped?: boolean
  succeeded?: number
}

export type SyncBusinessProfilesAllStatus = {
  message: string | null
  status: 'idle' | 'syncing' | 'success' | 'failed'
}

type SyncBusinessProfilesAllButtonProps = {
  buttonMargin?: boolean
  onStatusChange?: (next: SyncBusinessProfilesAllStatus) => void
  showMessage?: boolean
}

export const SyncBusinessProfilesAllButton: React.FC<SyncBusinessProfilesAllButtonProps> = ({
  buttonMargin = true,
  onStatusChange,
  showMessage = true,
}) => {
  const { config } = useConfig()
  const [status, setStatus] = useState<'idle' | 'syncing' | 'success' | 'failed'>('idle')
  const [message, setMessage] = useState<string | null>(null)

  const updateStatus = (
    nextStatus: SyncBusinessProfilesAllStatus['status'],
    nextMessage: string | null,
  ) => {
    setStatus(nextStatus)
    setMessage(nextMessage)
    onStatusChange?.({ message: nextMessage, status: nextStatus })
  }

  const apiBase =
    typeof (config as { routes?: { api?: unknown } } | undefined)?.routes?.api === 'string'
      ? ((config as { routes?: { api?: string } }).routes?.api ?? '/api')
      : '/api'

  const syncAll = async () => {
    updateStatus('syncing', null)

    try {
      const response = await fetch(`${apiBase}/business-profiles/sync-all`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        credentials: 'include',
      })

      const raw = await response.text()
      let payload: SyncAllResponse | null = null

      try {
        payload = JSON.parse(raw) as SyncAllResponse
      } catch {
        payload = null
      }

      if (!response.ok) {
        throw new Error(payload?.message || raw || 'Business profile sync failed')
      }

      if (payload?.skipped) {
        updateStatus('success', payload.reason || 'Sync skipped.')
        return
      }

      const candidates = typeof payload?.candidates === 'number' ? payload.candidates : null
      const succeeded = typeof payload?.succeeded === 'number' ? payload.succeeded : null
      const failed = typeof payload?.failed === 'number' ? payload.failed : null

      const parts = [
        candidates !== null ? `Candidates: ${candidates}` : null,
        succeeded !== null ? `Succeeded: ${succeeded}` : null,
        failed !== null ? `Failed: ${failed}` : null,
      ].filter(Boolean)

      updateStatus('success', parts.length > 0 ? parts.join(' | ') : 'Sync completed.')
    } catch (err) {
      updateStatus('failed', err instanceof Error ? err.message : 'Business profile sync failed')
    }
  }

  const button = (
    <Button
      buttonStyle="secondary"
      className={showMessage ? `${baseClass}__button` : undefined}
      disabled={status === 'syncing'}
      margin={buttonMargin}
      onClick={syncAll}
      type="button"
    >
      {status === 'syncing' ? 'Syncing business profiles...' : 'Sync business profiles'}
    </Button>
  )

  if (!showMessage) return button

  return (
    <div className={baseClass}>
      {button}
      {message ? (
        <p
          className={`${baseClass}__message ${status === 'failed' ? `${baseClass}__message--failed` : `${baseClass}__message--ok`}`}
        >
          {message}
        </p>
      ) : null}
    </div>
  )
}
