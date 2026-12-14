'use client'

import React from 'react'

import { cn } from '@/utilities/ui'

export type ContentPDFViewerProps = {
  description?: string
  downloadLabel?: string
  fileUrl: string
  height?: 'small' | 'medium' | 'large'
  showDownloadLink?: boolean
  title?: string
}

export const ContentPDFViewer: React.FC<ContentPDFViewerProps> = ({
  description,
  downloadLabel,
  fileUrl,
  height = 'medium',
  showDownloadLink = true,
  title,
}) => {
  return (
    <section className="w-full">
      {(title || description) && (
        <div className="mb-6 max-w-3xl">
          {title && <h3 className="text-3xl font-semibold leading-tight">{title}</h3>}
          {description && (
            <p className={cn('text-base leading-7 text-muted-foreground', title && 'mt-3')}>
              {description}
            </p>
          )}
        </div>
      )}
      <div className="overflow-hidden rounded-lg border border-border bg-muted shadow-sm">
        <iframe
          aria-label={title || 'PDF document'}
          className={cn('w-full bg-background', {
            'h-[32rem]': height === 'small',
            'h-[44rem]': height === 'medium',
            'h-[56rem]': height === 'large',
          })}
          src={fileUrl}
          title={title || 'PDF document'}
        />
      </div>
      {showDownloadLink && (
        <a className="mt-3 inline-flex underline" download={downloadLabel || true} href={fileUrl}>
          Download PDF
        </a>
      )}
    </section>
  )
}
