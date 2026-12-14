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

export const SyncBusinessProfilesAllButton: React.FC = () => {
  const { config } = useConfig()
  const [status, setStatus] = useState<'idle' | 'syncing' | 'success' | 'failed'>('idle')
  const [message, setMessage] = useState<string | null>(null)

  const apiBase =
    typeof (config as { routes?: { api?: unknown } } | undefined)?.routes?.api === 'string'
      ? ((config as { routes?: { api?: string } }).routes?.api ?? '/api')
      : '/api'

  const syncAll = async () => {
    setStatus('syncing')
    setMessage(null)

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

      setStatus('success')

      if (payload?.skipped) {
        setMessage(payload.reason || 'Sync skipped.')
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

      setMessage(parts.length > 0 ? parts.join(' | ') : 'Sync completed.')
    } catch (err) {
      setStatus('failed')
      setMessage(err instanceof Error ? err.message : 'Business profile sync failed')
    }
  }

  return (
    <div className={baseClass}>
      <Button
        buttonStyle="secondary"
        className={`${baseClass}__button`}
        disabled={status === 'syncing'}
        onClick={syncAll}
        type="button"
      >
        {status === 'syncing' ? 'Syncing business profiles...' : 'Sync business profiles'}
      </Button>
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
