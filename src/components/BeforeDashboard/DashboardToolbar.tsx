'use client'

import { useAuth } from '@payloadcms/ui'
import React, { useState } from 'react'
import { checkRole } from '@/access/utilities'
import { ClearWanderwheelCache } from '@/components/Admin/DeleteJournalEntries'
import { RunDiscoveryButton } from '@/components/Admin/RunDiscoveryButton'
import { SyncBusinessProfilesAllButton } from '@/components/Admin/SyncBusinessProfilesAllButton'

const DISCOVERY_IDLE_HINT =
  'Refresh discovery and publish missing stops, rides and events for upcoming trip days.'

type StatusTone = 'default' | 'error' | 'success'

type StatusItem = {
  message: string
  tone: StatusTone
}

export const DashboardToolbar: React.FC = () => {
  const { user } = useAuth()
  const isAdmin = checkRole(['Admin'], user)

  const [discoveryStatus, setDiscoveryStatus] = useState<StatusItem | null>(null)
  const [cacheStatus, setCacheStatus] = useState<StatusItem | null>(null)
  const [syncStatus, setSyncStatus] = useState<StatusItem | null>(null)

  const statusItems: Array<{ key: string; message: string; tone: StatusTone }> = []

  if (discoveryStatus?.message) {
    statusItems.push({ key: 'discovery', ...discoveryStatus })
  }
  if (cacheStatus?.message) {
    statusItems.push({ key: 'cache', ...cacheStatus })
  }
  if (syncStatus?.message) {
    statusItems.push({ key: 'sync', ...syncStatus })
  }

  const showDiscoveryHint = isAdmin && statusItems.length === 0

  return (
    <div className="before-dashboard__toolbar">
      <div aria-label="Admin actions" className="before-dashboard__toolbar-actions" role="toolbar">
        <RunDiscoveryButton
          buttonMargin={false}
          onStatusChange={setDiscoveryStatus}
          showStatus={false}
        />
        <ClearWanderwheelCache
          buttonMargin={false}
          onStatusChange={setCacheStatus}
          showStatus={false}
        />
        <SyncBusinessProfilesAllButton
          buttonMargin={false}
          onStatusChange={({ message, status }) => {
            if (!message) {
              setSyncStatus(null)
              return
            }
            setSyncStatus({
              message,
              tone: status === 'failed' ? 'error' : status === 'success' ? 'success' : 'default',
            })
          }}
          showMessage={false}
        />
      </div>
      {statusItems.length > 0 || showDiscoveryHint ? (
        <div className="before-dashboard__toolbar-status" role="status">
          {showDiscoveryHint ? (
            <p className="before-dashboard__toolbar-message before-dashboard__toolbar-message--muted">
              {DISCOVERY_IDLE_HINT}
            </p>
          ) : (
            statusItems.map((item) => (
              <p
                key={item.key}
                className={[
                  'before-dashboard__toolbar-message',
                  item.tone === 'success' && 'before-dashboard__toolbar-message--ok',
                  item.tone === 'error' && 'before-dashboard__toolbar-message--failed',
                ]
                  .filter(Boolean)
                  .join(' ')}
              >
                {item.message}
              </p>
            ))
          )}
        </div>
      ) : null}
    </div>
  )
}
