'use client'

import { usePathname, useSearchParams } from 'next/navigation'
import { useEffect, useMemo } from 'react'

type PropertyRow = {
  key?: string | null
  value?: string | null
}

type DittofeedTrackingSettings = {
  enabled?: boolean | null
  includeSearchParams?: boolean | null
  pageEventName?: string | null
  properties?: PropertyRow[] | null
  requireConsent?: boolean | null
  trackPageViews?: boolean | null
}

type Props = {
  settings?: DittofeedTrackingSettings | null
}

const ANONYMOUS_ID_KEY = 'dittofeed_anonymous_id'
const CONSENT_KEY = 'dittofeed_tracking_consent'

const getAnonymousId = (): string => {
  const existing = window.localStorage.getItem(ANONYMOUS_ID_KEY)

  if (existing) return existing

  const id = window.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`
  window.localStorage.setItem(ANONYMOUS_ID_KEY, id)

  return id
}

const getConfiguredProperties = (properties?: PropertyRow[] | null): Record<string, string> => {
  const values: Record<string, string> = {}

  for (const item of properties || []) {
    if (item?.key && item.value) values[item.key] = item.value
  }

  return values
}

export const DittofeedPageTracker: React.FC<Props> = ({ settings }) => {
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const search = searchParams.toString()
  const properties = useMemo(() => getConfiguredProperties(settings?.properties), [settings?.properties])

  useEffect(() => {
    if (!settings?.enabled || settings.trackPageViews === false || !pathname) return

    if (settings.requireConsent && window.localStorage.getItem(CONSENT_KEY) !== 'true') {
      return
    }

    const query = settings.includeSearchParams && search ? `?${search}` : ''
    const path = `${pathname}${query}`
    const url = `${window.location.origin}${path}`

    void fetch('/api/dittofeed/page', {
      body: JSON.stringify({
        anonymousId: getAnonymousId(),
        name: settings.pageEventName || 'Page Viewed',
        path: pathname,
        properties,
        referrer: document.referrer || undefined,
        search: settings.includeSearchParams ? search : undefined,
        title: document.title || undefined,
        url,
      }),
      headers: {
        'Content-Type': 'application/json',
      },
      method: 'POST',
    }).catch((error) => {
      console.warn('Dittofeed page tracking failed.', error)
    })
  }, [
    pathname,
    properties,
    search,
    settings?.enabled,
    settings?.includeSearchParams,
    settings?.pageEventName,
    settings?.requireConsent,
    settings?.trackPageViews,
  ])

  return null
}
