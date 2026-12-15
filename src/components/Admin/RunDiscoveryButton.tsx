'use client'

import { Button, useAuth, useConfig } from '@payloadcms/ui'
import { useState } from 'react'
import { checkRole } from '@/access/utilities'

export function RunDiscoveryButton() {
  const { user } = useAuth()
  const { config } = useConfig()
  const [running, setRunning] = useState(false)
  const [message, setMessage] = useState('')
  if (!checkRole(['Admin'], user)) return null

  async function run() {
    setRunning(true)
    let completed = 0
    let failed = 0
    let added = 0
    let updated = 0
    let planFailures = 0
    let trips: string[] = []
    const endpoint = config.routes.api + '/wanderwheel/run-discovery'
    try {
      for (;;) {
        setMessage(
          `Running discovery. Keep this tab open. Completed ${completed}, failed ${failed}.`,
        )
        const start = completed + failed === 0 ? '?start=1' : ''
        const response = await fetch(endpoint + start, {
          method: 'POST',
        })
        if (!response.ok) throw new Error()
        const { status, tripIds } = await response.json()
        if (tripIds) trips = tripIds
        if (status === 'done') break
        if (status === 'success') completed++
        else if (status === 'error-reached-max-retries') failed++
        else throw new Error()
      }
      for (const [index, id] of trips.entries()) {
        setMessage(`Publishing itinerary ${index + 1} of ${trips.length}. Keep this tab open.`)
        try {
          const response = await fetch(endpoint + '?publish=' + encodeURIComponent(id), {
            method: 'POST',
          })
          if (!response.ok) throw new Error()
          const result = await response.json()
          added += result.added
          updated += result.updated
        } catch {
          planFailures++
        }
      }
      setMessage(
        `Discovery jobs completed ${completed}, failed ${failed}. Itinerary entries added ${added}, updated ${updated}. ${planFailures ? planFailures + ' trips failed to publish. Run again to retry.' : ''}`,
      )
    } catch {
      setMessage(
        `Discovery stopped after ${completed} completed jobs. Check System → Jobs and try again.`,
      )
    } finally {
      setRunning(false)
    }
  }

  return (
    <div>
      <Button type="button" disabled={running} onClick={run}>
        {running ? 'Running discovery…' : 'Run all discovery'}
      </Button>
      <div role="status">
        {message ||
          'Refresh discovery and publish missing stops, rides and events for upcoming trip days.'}
      </div>
    </div>
  )
}
