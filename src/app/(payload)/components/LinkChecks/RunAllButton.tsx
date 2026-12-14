'use client'

import { Pill } from '@payloadcms/ui'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { toast } from 'sonner'

export function RunAllLinkChecksButton() {
  const router = useRouter()
  const [isRunning, setIsRunning] = useState(false)

  const handleRunAll = async () => {
    if (isRunning) return

    setIsRunning(true)

    try {
      const runResponse = await fetch('/api/link-checks/run-all', {
        method: 'POST',
      })

      if (!runResponse.ok) {
        const error = await runResponse.json().catch(() => ({ message: 'Unknown error' }))
        throw new Error(error.message || 'Failed to queue link checks')
      }

      const result = (await runResponse.json()) as { queued?: number }
      const queued = result.queued ?? 0

      if (queued === 0) {
        toast.info('No enabled link checks to run.')
        return
      }

      await fetch(`/api/jobs/run?limit=${queued}`, { credentials: 'include' }).catch(() => {
        // Runner may still be busy from a previous check; the jobs remain queued.
      })

      toast.success(
        queued === 1 ? 'Queued 1 link check.' : `Queued ${queued} link checks.`,
      )

      router.refresh()
    } catch (error) {
      toast.error(
        `Failed to run link checks: ${error instanceof Error ? error.message : 'Unknown error'}`,
      )
    } finally {
      setIsRunning(false)
    }
  }

  return (
    <Pill onClick={isRunning ? undefined : handleRunAll} pillStyle="light" size="small">
      {isRunning ? 'Running…' : 'Run All Checks'}
    </Pill>
  )
}
