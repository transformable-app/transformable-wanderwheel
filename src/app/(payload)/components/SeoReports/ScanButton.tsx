'use client'

import { Button } from '@payloadcms/ui'
import { toast } from 'sonner'

interface ScanButtonProps {
  reportId?: string
}

export function ScanButton({ reportId }: ScanButtonProps) {
  const handleScan = async () => {
    try {
      const response = await fetch('/api/seo/scan', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ reportId }),
      })

      if (!response.ok) {
        const error = await response.json().catch(() => ({ error: 'Unknown error' }))
        throw new Error(error.error || 'Failed to start scan')
      }

      const data = await response.json()
      toast.success(`SEO scan started! Job ID: ${data.jobId}`)
    } catch (error) {
      toast.error(`Failed to start scan: ${error instanceof Error ? error.message : 'Unknown error'}`)
    }
  }

  return (
    <Button buttonStyle="secondary" onClick={handleScan} size="small" type="button">
      Scan Now
    </Button>
  )
}
