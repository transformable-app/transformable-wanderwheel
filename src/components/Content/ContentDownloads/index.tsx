import { Download, ExternalLink, FileText, Image as ImageIcon } from 'lucide-react'
import React from 'react'

import { Media } from '@/components/Media'
import type { Media as MediaType } from '@/payload-types'
import { cn } from '@/utilities/ui'

export type ContentDownloadItem = {
  description?: string
  file?: MediaType
  href: string
  id?: string
  image?: MediaType
  label: string
  openInNewTab?: boolean
  title?: string
  type: 'external' | 'media'
}

type ContentDownloadsProps = {
  className?: string
  columns?: 1 | 2 | 3 | 4
  gap?: 'sm' | 'md' | 'lg'
  items: ContentDownloadItem[]
}

const gridCols = {
  1: 'grid-cols-1',
  2: 'grid-cols-1 md:grid-cols-2',
  3: 'grid-cols-1 md:grid-cols-2 xl:grid-cols-3',
  4: 'grid-cols-1 md:grid-cols-2 xl:grid-cols-4',
}

const gapClasses = {
  sm: 'gap-4',
  md: 'gap-6',
  lg: 'gap-8',
}

const formatBytes = (value?: number | null) => {
  if (!value || value <= 0) return null

  const units = ['B', 'KB', 'MB', 'GB']
  let size = value
  let unitIndex = 0

  while (size >= 1024 && unitIndex < units.length - 1) {
    size /= 1024
    unitIndex += 1
  }

  return `${size >= 10 || unitIndex === 0 ? Math.round(size) : size.toFixed(1)} ${units[unitIndex]}`
}

const getFileTypeLabel = (item: ContentDownloadItem) => {
  if (item.type === 'external') return 'External Link'

  if (item.file?.mimeType) {
    const [type, subtype] = item.file.mimeType.split('/')
    if (subtype) return subtype.toUpperCase()
    if (type) return type.toUpperCase()
  }

  return 'File'
}

const getDisplayTitle = (item: ContentDownloadItem) => {
  if (item.title?.trim()) return item.title
  if (item.file?.filename) return item.file.filename

  return item.type === 'external' ? 'External resource' : 'Download'
}

export const ContentDownloads: React.FC<ContentDownloadsProps> = ({
  className,
  columns = 3,
  gap = 'md',
  items,
}) => {
  if (!items || items.length === 0) return null

  return (
    <div className={cn('w-full', className)}>
      <div className={cn('grid', gridCols[columns], gapClasses[gap])}>
        {items.map((item, index) => {
          const filesize = formatBytes(item.file?.filesize)
          const metaParts = [getFileTypeLabel(item), filesize].filter(Boolean)
          const newTabProps = item.openInNewTab
            ? { rel: 'noopener noreferrer', target: '_blank' }
            : {}
          const Icon = item.type === 'external' ? ExternalLink : Download

          return (
            <article
              className="flex h-full min-h-[20rem] flex-col overflow-hidden rounded-lg border border-border bg-card text-card-foreground shadow-sm transition-transform duration-300 hover:-translate-y-1"
              key={item.id || index}
            >
              {item.image ? (
                <div className="relative h-48 overflow-hidden">
                  <Media
                    fill
                    imgClassName="object-cover object-center transition-transform duration-500 hover:scale-[1.04]"
                    pictureClassName="absolute inset-0"
                    resource={item.image}
                    size="(max-width: 768px) 100vw, (max-width: 1280px) 50vw, 33vw"
                  />
                </div>
              ) : (
                <div className="flex h-28 items-center justify-center bg-muted">
                  {item.type === 'external' ? (
                    <ExternalLink aria-hidden className="h-10 w-10 text-muted-foreground" />
                  ) : item.file?.mimeType?.startsWith('image/') ? (
                    <ImageIcon aria-hidden className="h-10 w-10 text-muted-foreground" />
                  ) : (
                    <FileText aria-hidden className="h-10 w-10 text-muted-foreground" />
                  )}
                </div>
              )}

              <div className="flex flex-1 flex-col px-7 py-8 md:px-8">
                <div className="flex flex-wrap items-center gap-3">
                  <span className="rounded-md bg-primary px-3 py-1.5 text-xs font-bold uppercase tracking-[0.04em] text-primary-foreground">
                    {item.type === 'external' ? 'Link' : 'Download'}
                  </span>
                </div>

                <h3 className="mt-5 max-w-[24ch] text-2xl font-semibold leading-tight">
                  {getDisplayTitle(item)}
                </h3>

                {item.description ? (
                  <p className="mt-4 line-clamp-3 text-base leading-7 text-muted-foreground">
                    {item.description}
                  </p>
                ) : null}

                {metaParts.length > 0 ? (
                  <p className="mt-4 flex items-center gap-2 text-sm font-medium text-muted-foreground">
                    <FileText aria-hidden className="h-4 w-4" />
                    <span>{metaParts.join(' / ')}</span>
                  </p>
                ) : null}

                <div className="mt-auto pt-7">
                  <a
                    className="inline-flex rounded-md border border-primary bg-primary px-5 py-3 text-sm font-bold uppercase tracking-[0.04em] text-primary-foreground transition-colors hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-4"
                    href={item.href}
                    {...newTabProps}
                  >
                    <span className="inline-flex items-center gap-3">
                      <Icon aria-hidden className="h-5 w-5" strokeWidth={1.75} />
                      <span>{item.label}</span>
                    </span>
                  </a>
                </div>
              </div>
            </article>
          )
        })}
      </div>
    </div>
  )
}
