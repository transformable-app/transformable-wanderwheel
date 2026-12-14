'use client'

import { usePathname } from 'next/navigation'
import { useEffect, useMemo } from 'react'

type PropertyRow = {
  key?: string | null
  value?: string | null
}

type Props = {
  blockName?: string | null
  blockType?: 'dittofeedTrack'
  enabled?: boolean | null
  eventName?: string | null
  fireOncePerSession?: boolean | null
  id?: string | null
  properties?: PropertyRow[] | null
  requireConsent?: boolean | null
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

const getProperties = (properties?: PropertyRow[] | null): Record<string, string> => {
  const values: Record<string, string> = {}

  for (const item of properties || []) {
    if (item?.key && item.value) values[item.key] = item.value
  }

  return values
}

export const DittofeedTrackBlock: React.FC<Props> = ({
  blockName,
  enabled,
  eventName,
  fireOncePerSession,
  id,
  properties,
  requireConsent,
}) => {
  const pathname = usePathname()
  const propertyValues = useMemo(() => getProperties(properties), [properties])

  useEffect(() => {
    if (!enabled || !eventName) return

    if (requireConsent && window.localStorage.getItem(CONSENT_KEY) !== 'true') {
      return
    }

    const sessionKey = `dittofeed_track_block:${id || blockName || eventName}:${pathname}`

    if (fireOncePerSession !== false && window.sessionStorage.getItem(sessionKey) === 'true') {
      return
    }

    if (fireOncePerSession !== false) {
      window.sessionStorage.setItem(sessionKey, 'true')
    }

    void fetch('/api/dittofeed/track', {
      body: JSON.stringify({
        anonymousId: getAnonymousId(),
        event: eventName,
        properties: {
          ...propertyValues,
          blockId: id,
          blockName,
          path: pathname,
          title: document.title || undefined,
          url: window.location.href,
        },
      }),
      headers: {
        'Content-Type': 'application/json',
      },
      method: 'POST',
    }).catch((error) => {
      console.warn('Dittofeed block tracking failed.', error)
    })
  }, [blockName, enabled, eventName, fireOncePerSession, id, pathname, propertyValues, requireConsent])

  return null
}
