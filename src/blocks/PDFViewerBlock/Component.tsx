import React from 'react'

import { ContentPDFViewer } from '@/components/Content/ContentPDFViewer'
import type { Media, PDFViewerBlock as PDFViewerBlockProps } from '@/payload-types'
import { cn } from '@/utilities/ui'

const getPDFUrl = (pdf?: string | number | Media | null) => {
  if (!pdf || typeof pdf !== 'object') return undefined

  return typeof pdf.url === 'string' && pdf.url.length > 0 ? pdf.url : undefined
}

export const PDFViewerBlock: React.FC<PDFViewerBlockProps> = ({
  description,
  height = 'medium',
  id,
  pdf,
  showDownloadLink = true,
  title,
  width = 'content',
}) => {
  const pdfUrl = getPDFUrl(pdf)

  if (!pdfUrl) return null

  const filename = typeof pdf === 'object' && pdf?.filename ? pdf.filename : 'PDF document'

  return (
    <div className={cn('my-16', width === 'content' && 'container')} id={`block-${id}`}>
      <ContentPDFViewer
        description={description || undefined}
        downloadLabel={filename}
        fileUrl={pdfUrl}
        height={height || 'medium'}
        showDownloadLink={showDownloadLink !== false}
        title={title || filename}
      />
    </div>
  )
}
