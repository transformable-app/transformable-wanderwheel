'use client'

import { useEffect, useMemo, useState } from 'react'
import { useConfig } from '@payloadcms/ui'
import type { Page } from '@/payload-types'

type PageRelationship = Pick<Page, 'slug' | 'title'> & {
  id?: number | string
}

type PageCellProps = {
  cellData?: unknown
  rowData?: {
    page?: unknown
  }
}

const pageCache = new Map<string, Promise<PageRelationship | null>>()

const getRelationID = (value: unknown): string | null => {
  if (typeof value === 'string') return value
  if (typeof value === 'number') return String(value)
  if (value && typeof value === 'object' && 'id' in value) {
    const id = (value as { id?: unknown }).id
    if (typeof id === 'string') return id
    if (typeof id === 'number') return String(id)
  }

  return null
}

const getPopulatedPage = (value: unknown): PageRelationship | null => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null

  const page = value as Partial<PageRelationship>

  if (typeof page.slug !== 'string') return null

  return {
    id: page.id,
    slug: page.slug,
    title: typeof page.title === 'string' ? page.title : page.slug,
  }
}

const getRelationshipLabel = (value: unknown): string => {
  if (value === null || value === undefined) return ''
  if (typeof value === 'string' || typeof value === 'number') return String(value)

  const page = getPopulatedPage(value)
  return page?.title || 'Untitled page'
}

const getPagePreviewHref = (slug: string): string => {
  if (!slug) return '/api/admin-page-preview?slug=home'

  return `/api/admin-page-preview?slug=${encodeURIComponent(slug)}`
}

const getAPIBase = (config: unknown): string => {
  return typeof (config as { routes?: { api?: unknown } } | undefined)?.routes?.api === 'string'
    ? ((config as { routes?: { api?: string } }).routes?.api ?? '/api')
    : '/api'
}

const fetchPage = (apiBase: string, id: string): Promise<PageRelationship | null> => {
  const cacheKey = `${apiBase}:${id}`
  const cached = pageCache.get(cacheKey)

  if (cached) return cached

  const request = fetch(
    `${apiBase}/pages/${encodeURIComponent(id)}?depth=0&select[title]=true&select[slug]=true`,
    {
      credentials: 'include',
    },
  )
    .then(async (response) => {
      if (!response.ok) return null

      return getPopulatedPage(await response.json())
    })
    .catch(() => null)

  pageCache.set(cacheKey, request)
  return request
}

export const BusinessProfilePageCell = ({ cellData, rowData }: PageCellProps) => {
  const { config } = useConfig()
  const value = cellData ?? rowData?.page
  const initialPage = useMemo(() => getPopulatedPage(value), [value])
  const relationID = useMemo(() => getRelationID(value), [value])
  const apiBase = getAPIBase(config)
  const [page, setPage] = useState<PageRelationship | null>(initialPage)
  const [isLoading, setIsLoading] = useState(false)

  useEffect(() => {
    let isMounted = true

    if (initialPage) {
      setPage(initialPage)
      setIsLoading(false)
      return
    }

    if (!relationID) {
      setPage(null)
      setIsLoading(false)
      return
    }

    setPage(null)
    setIsLoading(true)

    void fetchPage(apiBase, relationID).then((fetchedPage) => {
      if (!isMounted) return

      setPage(fetchedPage)
      setIsLoading(false)
    })

    return () => {
      isMounted = false
    }
  }, [apiBase, initialPage, relationID])

  if (!page) return isLoading ? 'Loading page...' : getRelationshipLabel(value) || null

  return (
    <a
      href={getPagePreviewHref(page.slug)}
      onClick={(event) => event.stopPropagation()}
      rel="noopener noreferrer"
      target="_blank"
    >
      {page.title || page.slug}
    </a>
  )
}
