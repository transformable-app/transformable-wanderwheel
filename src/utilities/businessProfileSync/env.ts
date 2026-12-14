const TRUE_VALUES = new Set(['1', 'on', 'true', 'yes'])
const DEFAULT_SCRAPE_REQUEST_DELAY_MS = 30_000

export const parseBusinessProfileSyncEnabled = (value: unknown): boolean => {
  if (typeof value !== 'string') return false

  return TRUE_VALUES.has(value.trim().toLowerCase())
}

export const getBusinessProfileSyncEnabledFromEnv = (): boolean =>
  parseBusinessProfileSyncEnabled(Reflect.get(process.env, 'BUSINESS_PROFILE_SYNC_ENABLED'))

export const parseBusinessProfileScrapeRequestDelayMs = (value: unknown): number | undefined => {
  if (typeof value === 'string' && !value.trim()) return undefined
  if (typeof value !== 'string' && typeof value !== 'number') return undefined

  const parsed = Number(value)
  if (!Number.isFinite(parsed)) return undefined

  return Math.max(0, Math.round(parsed))
}

export const getBusinessProfileScrapeRequestDelayMsFromEnv = (): number =>
  parseBusinessProfileScrapeRequestDelayMs(
    Reflect.get(process.env, 'BUSINESS_PROFILE_SCRAPE_REQUEST_DELAY_MS'),
  ) ?? DEFAULT_SCRAPE_REQUEST_DELAY_MS
