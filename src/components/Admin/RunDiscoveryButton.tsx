'use client'

import { Button, useAuth, useConfig } from '@payloadcms/ui'
import { useState } from 'react'
import { checkRole } from '@/access/utilities'

export type RunDiscoveryStatus = {
  message: string
  tone: 'default' | 'error' | 'success'
}

type RunDiscoveryButtonProps = {
  buttonMargin?: boolean
  onStatusChange?: (status: RunDiscoveryStatus) => void
  showStatus?: boolean
}

export function RunDiscoveryButton({
  buttonMargin = true,
  onStatusChange,
  showStatus = true,
}: RunDiscoveryButtonProps = {}) {
  const { user } = useAuth()
  const { config } = useConfig()
  const [running, setRunning] = useState(false)
  const [message, setMessage] = useState('')
  if (!checkRole(['Admin'], user)) return null

  function updateStatus(nextMessage: string, tone: RunDiscoveryStatus['tone'] = 'default') {
    setMessage(nextMessage)
    onStatusChange?.({ message: nextMessage, tone })
  }

  async function run() {
    setRunning(true)
    const endpoint = config.routes.api + '/wanderwheel/run-discovery'
    async function post(query: string, timeout = 30000) {
      const response = await fetch(endpoint + query, {
        method: 'POST',
        signal: AbortSignal.timeout(timeout),
      })
      if (!response.ok) throw new Error('Discovery request failed')
      return response.json()
    }
    let added = 0,
      failed = 0,
      completed = 0
    try {
      updateStatus('Checking upcoming trips and queued discovery jobs…')
      const before = await post('?summary=1')
      const { tripIds, jobIds }: { tripIds: string[]; jobIds: string[] } =
        await post('?start=1&prepare=1')
      async function publish(seed: boolean) {
        for (const [index, id] of tripIds.entries()) {
          updateStatus(
            `${seed ? 'Publishing available stops' : 'Refreshing itineraries'} · trip ${index + 1} of ${tripIds.length}`,
          )
          try {
            const result = await post(
              '?publish=' + encodeURIComponent(id) + (seed ? '&seed=1' : ''),
              60000,
            )
            added += result.added
          } catch {
            failed++
          }
        }
      }
      await publish(true)
      for (const [index, id] of jobIds.entries()) {
        updateStatus(
          `Published ${added} initial entries. Discovery job ${index + 1} of ${jobIds.length}. Completed ${completed}, failed ${failed}. Keep this tab open.`,
        )
        try {
          const { status } = await post('?job=' + encodeURIComponent(id), 120000)
          if (status === 'success') completed++
          else if (status !== 'done') failed++
        } catch {
          failed++
        }
      }
      await publish(false)
      const { revisions, counts, queue } = await post('?summary=1')
      const ids = Object.keys(revisions)
      const created = ids.filter((id) => before.revisions[id] === undefined).length
      const updated = ids.filter(
        (id) => before.revisions[id] !== undefined && before.revisions[id] !== revisions[id],
      ).length
      updateStatus(
        [
          `Upcoming itineraries have ${ids.length} entries. Added ${created}, updated ${updated} during this run.`,
          `Stops ${counts.stops}, fuel ${counts.fuel}, stays ${counts.stays}, trails ${counts.trails}, open rides ${counts.openRides}, events ${counts.events}.`,
          `Discovery queue now has ${queue.processing} running, ${queue.pending} pending and ${queue.failed} failed.`,
          failed ? `${failed} requests failed or timed out. Check System → Jobs.` : '',
        ]
          .filter(Boolean)
          .join(' '),
        failed > 0 ? 'error' : 'success',
      )
    } catch {
      updateStatus('Could not read discovery status. Check System → Jobs and try again.', 'error')
    } finally {
      setRunning(false)
    }
  }

  const button = (
    <Button margin={buttonMargin} type="button" disabled={running} onClick={run}>
      {running ? 'Running discovery…' : 'Run all discovery'}
    </Button>
  )

  if (!showStatus) return button

  return (
    <div>
      {button}
      <div role="status">
        {message ||
          'Refresh discovery and publish missing stops, rides and events for upcoming trip days.'}
      </div>
    </div>
  )
}
