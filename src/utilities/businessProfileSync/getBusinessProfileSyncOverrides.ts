import type { PayloadRequest } from 'payload'

import type { BusinessProfileFetchTransport, BusinessProfileSyncOverrides } from './types'

type AdminSettingsWithBusinessProfileSync = {
  businessProfileSync?: {
    enabledOverride?: 'env' | 'false' | 'true' | null
    fetchTransportOverride?: 'direct' | 'env' | 'firecrawl' | null
    firecrawlTimeoutMs?: number | null
    firecrawlWaitForMs?: number | null
    googleCookie?: string | null
    logRawHtmlOverride?: 'env' | 'false' | 'true' | null
    maxPhotosPerProfile?: number | null
    maxProfilesPerRun?: number | null
    maxReviewsPerProfile?: number | null
    scrapeRequestDelayMs?: number | null
  }
}

const parseEnabledOverride = (value: unknown): boolean | undefined => {
  if (value === 'true') return true
  if (value === 'false') return false
  return undefined
}

const parseTransportOverride = (value: unknown): BusinessProfileFetchTransport | undefined => {
  if (value === 'direct') return 'direct'
  if (value === 'firecrawl') return 'firecrawl'
  return undefined
}

const parseBooleanOverride = (value: unknown): boolean | undefined => {
  if (value === 'true') return true
  if (value === 'false') return false
  return undefined
}

const toOptionalFiniteNumber = (value: unknown): number | undefined =>
  typeof value === 'number' && Number.isFinite(value) ? value : undefined

const toOptionalNonEmptyString = (value: unknown): string | undefined => {
  if (typeof value !== 'string') return undefined
  const trimmed = value.trim()
  return trimmed ? trimmed : undefined
}

export const getBusinessProfileSyncOverrides = async (
  req: PayloadRequest,
): Promise<BusinessProfileSyncOverrides> => {
  const adminSettings = (await req.payload.findGlobal({
    depth: 0,
    // Server-side jobs intentionally bypass access so they can read secret scraper overrides.
    overrideAccess: true,
    req,
    slug: 'admin-settings',
  })) as AdminSettingsWithBusinessProfileSync

  const settings = adminSettings.businessProfileSync

  return {
    enabled: parseEnabledOverride(settings?.enabledOverride),
    fetchTransport: parseTransportOverride(settings?.fetchTransportOverride),
    firecrawlTimeoutMs: toOptionalFiniteNumber(settings?.firecrawlTimeoutMs),
    firecrawlWaitForMs: toOptionalFiniteNumber(settings?.firecrawlWaitForMs),
    googleCookie: toOptionalNonEmptyString(settings?.googleCookie),
    logRawHtml: parseBooleanOverride(settings?.logRawHtmlOverride),
    maxPhotosPerProfile: toOptionalFiniteNumber(settings?.maxPhotosPerProfile),
    maxProfilesPerRun: toOptionalFiniteNumber(settings?.maxProfilesPerRun),
    maxReviewsPerProfile: toOptionalFiniteNumber(settings?.maxReviewsPerProfile),
    scrapeRequestDelayMs: toOptionalFiniteNumber(settings?.scrapeRequestDelayMs),
  }
}
