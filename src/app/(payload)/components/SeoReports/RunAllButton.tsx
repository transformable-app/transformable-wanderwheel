'use client'

import { Pill } from '@payloadcms/ui'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { toast } from 'sonner'

export function RunAllSeoReportsButton() {
  const router = useRouter()
  const [isRunning, setIsRunning] = useState(false)

  const handleRunAll = async () => {
    if (isRunning) return

    setIsRunning(true)

    try {
      const runResponse = await fetch('/api/seo-reports/run-all', {
        method: 'POST',
      })

      if (!runResponse.ok) {
        const error = await runResponse.json().catch(() => ({ message: 'Unknown error' }))
        throw new Error(error.message || 'Failed to queue SEO reports')
      }

      const result = (await runResponse.json()) as { queued?: number }
      const queued = result.queued ?? 0

      if (queued === 0) {
        toast.info('No enabled SEO reports to run.')
        return
      }

      await fetch(`/api/jobs/run?limit=${queued}`, { credentials: 'include' }).catch(() => {
        // Runner may still be busy from a previous job; the jobs remain queued.
      })

      toast.success(
        queued === 1 ? 'Queued 1 SEO report.' : `Queued ${queued} SEO reports.`,
      )

      router.refresh()
    } catch (error) {
      toast.error(
        `Failed to run SEO reports: ${error instanceof Error ? error.message : 'Unknown error'}`,
      )
    } finally {
      setIsRunning(false)
    }
  }

  return (
    <Pill onClick={isRunning ? undefined : handleRunAll} pillStyle="light" size="small">
      {isRunning ? 'Running…' : 'Run All Reports'}
    </Pill>
  )
}
