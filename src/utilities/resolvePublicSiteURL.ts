import { headers } from 'next/headers'
import { unstable_rethrow } from 'next/navigation'

import { getConfiguredPublicSiteURL, getRuntimePublicSiteURL } from './getURL'

function isLocalHost(host: string): boolean {
  const h = host.toLowerCase()
  return h === 'localhost' || h.startsWith('localhost:') || h.startsWith('127.0.0.1')
}

/**
 * Public site URL for the current request when possible (Docker + reverse proxy),
 * otherwise same as {@link getRuntimePublicSiteURL}.
 */
export async function resolvePublicSiteURL(): Promise<string> {
  const configured = getConfiguredPublicSiteURL()
  if (configured) return configured

  try {
    const h = await headers()
    const host =
      h.get('x-forwarded-host')?.split(',')[0]?.trim() || h.get('host')?.trim() || undefined
    if (host && !isLocalHost(host)) {
      const rawProto = h.get('x-forwarded-proto')?.split(',')[0]?.trim().toLowerCase()
      const proto = rawProto === 'http' || rawProto === 'https' ? rawProto : 'https'
      return `${proto}://${host}`.replace(/\/+$/, '')
    }
  } catch (error) {
    unstable_rethrow(error)
    // `headers()` only works during a request
  }

  return getRuntimePublicSiteURL()
}
