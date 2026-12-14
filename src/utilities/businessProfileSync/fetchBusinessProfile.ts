import type { PayloadRequest } from 'payload'

import { fetchViaFirecrawl } from './fetchViaFirecrawl'
import { getBusinessProfileSyncOverrides } from './getBusinessProfileSyncOverrides'
import { normalizeBusinessProfile } from './normalizeBusinessProfile'
import { parseBusinessProfile } from './parseBusinessProfile'
import { parseBusinessProfilePayload } from './parsePopularTimesPayload'
import { buildGoogleMapsSearchUrl } from './resolveGooglePlaceId'
import { upgradeSmallGooglePhotosInSyncData } from './upgradeGooglePhotoUrls'
import type {
  BusinessProfileMenu,
  BusinessProfilePhoto,
  BusinessProfileRelatedPlace,
  BusinessProfileReview,
  BusinessProfileService,
  BusinessProfileSyncData,
} from './types'

const hasPopularTimesData = (data: BusinessProfileSyncData['popularTimes']): boolean =>
  Boolean(
    typeof data?.currentPopularity === 'number' ||
      data?.weekly?.some((day) => day.data.some((value) => value > 0)) ||
      data?.waitTimes?.some((day) => day.data.some((value) => value > 0)),
  )

const getGoogleMapsPlaceID = (rawText: string): string | undefined =>
  rawText.match(/0x[0-9a-f]+:0x[0-9a-f]+/i)?.[0]

const GOOGLE_MAPS_PANE_WAIT_FOR_MS = 10_000
const GOOGLE_MAPS_REVIEW_PANE_WAIT_FOR_MS = 60_000

const getPaneWaitForMs = (waitForMs: number | undefined, minimumWaitForMs: number): number => {
  if (typeof waitForMs !== 'number' || !Number.isFinite(waitForMs)) return minimumWaitForMs

  return Math.max(0, Math.round(Math.max(waitForMs, minimumWaitForMs)))
}

const buildGoogleMapsReviewsUrl = (rawText: string): string | undefined => {
  const mapsPlaceID = getGoogleMapsPlaceID(rawText)
  if (!mapsPlaceID) return undefined

  return `https://www.google.com/maps/place//data=!4m4!3m3!1s${mapsPlaceID}!9m1!1b1`
}

const fetchGooglePlacesReviews = async (rawText: string, maxReviews?: number): Promise<BusinessProfileReview[] | undefined> => {
  const apiKey = process.env.GOOGLE_MAPS_API_KEY?.trim()
  const placeId = rawText.match(/query_place_id=([^&"\\]+)/i)?.[1]
  if (!apiKey || !placeId) return undefined

  try {
    const response = await fetch(`https://places.googleapis.com/v1/places/${encodeURIComponent(placeId)}`, {
      headers: {
        'X-Goog-Api-Key': apiKey,
        'X-Goog-FieldMask': 'reviews',
      },
      signal: AbortSignal.timeout(7000),
    })
    if (!response.ok) return undefined
    const payload = (await response.json()) as {
      reviews?: Array<{ authorAttribution?: { displayName?: string }; publishTime?: string; rating?: number; text?: { text?: string } }>
    }
    const reviews = payload.reviews?.map((review) => ({
      author: review.authorAttribution?.displayName,
      publishedAt: review.publishTime,
      rating: review.rating,
      text: review.text?.text,
    }))
    return reviews?.slice(0, maxReviews).filter((review) => review.text || review.author)
  } catch {
    return undefined
  }
}

export const buildGoogleMapsPhotosUrl = (rawText: string): string | undefined => {
  const mapsPlaceID = getGoogleMapsPlaceID(rawText)
  if (!mapsPlaceID) return undefined

  return `https://www.google.com/maps/place//data=!4m3!3m2!1s${mapsPlaceID}!10e5`
}

export const getGoogleMapsPhotoPaneTargetCount = ({
  maxPhotos,
  rawText,
}: {
  maxPhotos?: number
  rawText: string
}): number | undefined => {
  const advertisedCount = rawText.match(/\bsee all\s+([0-9,]+)\s+photos?\b/i)?.[1]
  if (!advertisedCount) return undefined

  const count = Number(advertisedCount.replaceAll(',', ''))
  if (!Number.isFinite(count) || count < 1) return undefined
  if (typeof maxPhotos !== 'number' || !Number.isFinite(maxPhotos)) return count

  return Math.min(count, Math.max(0, Math.floor(maxPhotos)))
}

const fetchGoogleMapsReviews = async ({
  googleCookie,
  logRawHtml,
  maxReviews,
  rawText,
  requestDelayMs,
  timeoutMs,
  waitForMs,
}: {
  googleCookie?: string
  logRawHtml?: boolean
  maxReviews?: number
  rawText: string
  requestDelayMs?: number
  timeoutMs?: number
  waitForMs?: number
}): Promise<BusinessProfileReview[] | undefined> => {
  const reviewsUrl = buildGoogleMapsReviewsUrl(rawText)
  if (!reviewsUrl) return undefined

  for (const paneWaitForMs of [
    GOOGLE_MAPS_PANE_WAIT_FOR_MS,
    getPaneWaitForMs(waitForMs, GOOGLE_MAPS_REVIEW_PANE_WAIT_FOR_MS),
  ]) {
    try {
      const result = await fetchViaFirecrawl(reviewsUrl, {
        googleCookie,
        logRawHtml,
        requestDelayMs,
        timeoutMs,
        mobile: true,
        // The reviews URL opens the pane directly; wait for Google Maps to populate its cards.
        waitForMs: paneWaitForMs,
      })
      const reviews = parseBusinessProfile({ maxReviews, rawText: result.rawText }).reviews
      if (reviews?.length) return reviews
    } catch {
      // Retry once below, then allow the structured profile scrape to provide fallback snippets.
    }
  }

  return undefined
}

const fetchGoogleMapsPhotos = async ({
  currentPhotos,
  googleCookie,
  logRawHtml,
  maxPhotos,
  rawText,
  requestDelayMs,
  timeoutMs,
  waitForMs,
}: {
  currentPhotos?: BusinessProfilePhoto[]
  googleCookie?: string
  logRawHtml?: boolean
  maxPhotos?: number
  rawText: string
  requestDelayMs?: number
  timeoutMs?: number
  waitForMs?: number
}): Promise<BusinessProfilePhoto[] | undefined> => {
  const targetPhotoCount = getGoogleMapsPhotoPaneTargetCount({ maxPhotos, rawText })
  const photosUrl = buildGoogleMapsPhotosUrl(rawText)
  if (!photosUrl || !targetPhotoCount || (currentPhotos?.length ?? 0) >= targetPhotoCount) {
    return undefined
  }

  try {
    const result = await fetchViaFirecrawl(photosUrl, {
      googleCookie,
      logRawHtml,
      requestDelayMs,
      timeoutMs,
      // The photo URL opens the gallery directly; wait for Google Maps to populate its initial tiles.
      waitForMs: getPaneWaitForMs(waitForMs, GOOGLE_MAPS_PANE_WAIT_FOR_MS),
    })

    return parseBusinessProfile({ maxPhotos: targetPhotoCount, rawText: result.rawText }).photos
  } catch {
    return undefined
  }
}

const fetchStructuredMapProfile = async ({
  address,
  googleCookie,
  logRawHtml,
  name,
  requestDelayMs,
  timeoutMs,
}: {
  address?: string
  googleCookie?: string
  logRawHtml?: boolean
  name?: string
  requestDelayMs?: number
  timeoutMs?: number
}): Promise<Partial<BusinessProfileSyncData> | undefined> => {
  if (!name) return undefined

  try {
    const result = await fetchViaFirecrawl(buildGoogleMapsSearchUrl({ address, name }), {
      googleCookie,
      logRawHtml,
      requestDelayMs,
      timeoutMs,
    })

    return parseBusinessProfilePayload(result.rawText)
  } catch {
    return undefined
  }
}

const mergeDefined = <T extends Record<string, unknown>>(
  fallback: T | undefined,
  override: Partial<T> | undefined,
): T | undefined => {
  if (!fallback && !override) return undefined

  const merged = { ...(fallback ?? {}) } as T

  for (const [key, value] of Object.entries(override ?? {})) {
    if (value !== undefined && value !== null) {
      ;(merged as Record<string, unknown>)[key] = value
    }
  }

  return merged
}

const removeNullishFields = <T>(value: T): T => {
  if (Array.isArray(value)) {
    return value.map((item) => removeNullishFields(item)) as T
  }

  if (!value || typeof value !== 'object') return value

  return Object.fromEntries(
    Object.entries(value)
      .filter(([, entry]) => entry !== undefined && entry !== null)
      .map(([key, entry]) => [key, removeNullishFields(entry)]),
  ) as T
}

const mergeByURL = <T extends { url?: string }>(
  fallback: T[] | undefined,
  override: T[] | undefined,
): T[] | undefined => {
  const merged: T[] = []
  const seen = new Set<string>()

  for (const item of [...(fallback ?? []), ...(override ?? [])]) {
    const key = item.url
    if (key && seen.has(key)) continue
    if (key) seen.add(key)
    merged.push(item)
  }

  return merged.length ? merged : undefined
}

const mergeMenus = (
  fallback: BusinessProfileMenu[] | undefined,
  override: BusinessProfileMenu[] | undefined,
): BusinessProfileMenu[] | undefined => mergeByURL(fallback, override)

const mergeStrings = (fallback: string[] | undefined, override: string[] | undefined): string[] | undefined => {
  const merged: string[] = []
  const seen = new Set<string>()

  for (const item of [...(fallback ?? []), ...(override ?? [])]) {
    const key = item.toLowerCase()
    if (seen.has(key)) continue

    seen.add(key)
    merged.push(item)
  }

  return merged.length ? merged : undefined
}

const mergeServices = (
  fallback: BusinessProfileService[] | undefined,
  override: BusinessProfileService[] | undefined,
): BusinessProfileService[] | undefined => {
  const merged: BusinessProfileService[] = []
  const seen = new Set<string>()

  for (const item of [...(fallback ?? []), ...(override ?? [])]) {
    const key = [item.name, item.description].filter(Boolean).join('|').toLowerCase()
    if (seen.has(key)) continue

    seen.add(key)
    merged.push(item)
  }

  return merged.length ? merged : undefined
}

const mergeReviews = (
  fallback: BusinessProfileReview[] | undefined,
  override: BusinessProfileReview[] | undefined,
): BusinessProfileReview[] | undefined => {
  const merged: BusinessProfileReview[] = []
  const seen = new Set<string>()

  for (const item of [...(fallback ?? []), ...(override ?? [])]) {
    const key = [item.author, item.publishedAt, item.rating, item.text].filter(Boolean).join('|').toLowerCase()
    if (seen.has(key)) continue

    seen.add(key)
    merged.push(item)
  }

  return merged.length ? merged : undefined
}

const mergeRelatedPlaces = (
  fallback: BusinessProfileRelatedPlace[] | undefined,
  override: BusinessProfileRelatedPlace[] | undefined,
): BusinessProfileRelatedPlace[] | undefined => {
  const merged: BusinessProfileRelatedPlace[] = []
  const seen = new Set<string>()

  for (const item of [...(fallback ?? []), ...(override ?? [])]) {
    const key = [item.name, item.address].filter(Boolean).join('|').toLowerCase()
    if (seen.has(key)) continue

    seen.add(key)
    merged.push(item)
  }

  return merged.length ? merged : undefined
}

const isGalleryCTA = (photo: BusinessProfilePhoto): boolean =>
  Boolean(photo.caption && /^see all \d+ photos/i.test(photo.caption))

const mergePhotos = (
  fallback: BusinessProfilePhoto[] | undefined,
  override: BusinessProfilePhoto[] | undefined,
): BusinessProfilePhoto[] | undefined => {
  if (!fallback?.length) return override
  if (!override?.length) return fallback
  if (override.length === 1 && isGalleryCTA(override[0]!)) return fallback
  if (fallback.length === 1 && isGalleryCTA(fallback[0]!)) return override
  if (override.some(isGalleryCTA) && !fallback.some(isGalleryCTA)) return fallback

  return override.length > fallback.length ? override : fallback
}

export const mergeStructuredProfile = ({
  fallbackName,
  normalized,
  structured,
}: {
  fallbackName?: string
  normalized: BusinessProfileSyncData
  structured?: Partial<BusinessProfileSyncData>
}): BusinessProfileSyncData => {
  const popularTimes = hasPopularTimesData(structured?.popularTimes)
    ? structured?.popularTimes
    : hasPopularTimesData(normalized.popularTimes)
      ? normalized.popularTimes
      : structured?.popularTimes ?? normalized.popularTimes

  return {
    ...normalized,
    amenities: mergeStrings(normalized.amenities, structured?.amenities),
    contact: mergeDefined(normalized.contact, structured?.contact),
    hours: structured?.hours ?? normalized.hours,
    identity: mergeDefined(normalized.identity, {
      ...structured?.identity,
      name: structured?.identity?.name || normalized.identity?.name || fallbackName,
    }),
    location: mergeDefined(normalized.location, {
      ...structured?.location,
      mapsUrl: normalized.location?.mapsUrl,
    }),
    menus: mergeMenus(normalized.menus, structured?.menus),
    photos: mergePhotos(normalized.photos, structured?.photos),
    popularTimes,
    rating: mergeDefined(normalized.rating, structured?.rating),
    relatedPlaces: mergeRelatedPlaces(normalized.relatedPlaces, structured?.relatedPlaces),
    reviews: mergeReviews(normalized.reviews, structured?.reviews),
    services: mergeServices(normalized.services, structured?.services),
  }
}

export const fetchBusinessProfile = async ({
  fallbackName,
  maxPhotos,
  maxReviews,
  req,
  url,
}: {
  fallbackName?: string
  maxPhotos?: number
  maxReviews?: number
  req: PayloadRequest
  url: string
}): Promise<BusinessProfileSyncData & { transport: 'direct' | 'firecrawl' }> => {
  const overrides = await getBusinessProfileSyncOverrides(req)
  const transport =
    overrides.fetchTransport ?? process.env.BUSINESS_PROFILE_FETCH_TRANSPORT ?? 'firecrawl'

  if (transport !== 'firecrawl') {
    throw new Error('Direct business profile scraping is not implemented; use Firecrawl transport')
  }

  const result = await fetchViaFirecrawl(url, {
    googleCookie: overrides.googleCookie,
    logRawHtml: overrides.logRawHtml,
    requestDelayMs: overrides.scrapeRequestDelayMs,
    timeoutMs: overrides.firecrawlTimeoutMs,
  })

  const normalized = normalizeBusinessProfile({
    maxPhotos,
    maxReviews,
    rawText: result.rawText,
    sourceUrl: url,
  })
  const photos = await fetchGoogleMapsPhotos({
    currentPhotos: normalized.photos,
    googleCookie: overrides.googleCookie,
    logRawHtml: overrides.logRawHtml,
    maxPhotos,
    rawText: result.rawText,
    requestDelayMs: overrides.scrapeRequestDelayMs,
    timeoutMs: overrides.firecrawlTimeoutMs,
    waitForMs: overrides.firecrawlWaitForMs,
  })
  const reviews = await fetchGoogleMapsReviews({
    googleCookie: overrides.googleCookie,
    logRawHtml: overrides.logRawHtml,
    maxReviews,
    rawText: result.rawText,
    requestDelayMs: overrides.scrapeRequestDelayMs,
    timeoutMs: overrides.firecrawlTimeoutMs,
    waitForMs: overrides.firecrawlWaitForMs,
  })
  const placesReviews = await fetchGooglePlacesReviews(url, maxReviews)
  const normalizedWithReviews = {
    ...normalized,
    photos: mergePhotos(normalized.photos, photos),
    reviews: mergeReviews(mergeReviews(normalized.reviews, reviews), placesReviews),
  }
  const structured = await fetchStructuredMapProfile({
    address: normalized.location?.address,
    googleCookie: overrides.googleCookie,
    logRawHtml: overrides.logRawHtml,
    // Prefer known profile name; parser-derived names can degrade to generic labels like "Menu".
    name: fallbackName || normalized.identity?.name,
    requestDelayMs: overrides.scrapeRequestDelayMs,
    timeoutMs: overrides.firecrawlTimeoutMs,
  })
  const merged = mergeStructuredProfile({
    fallbackName,
    normalized: normalizedWithReviews,
    structured,
  })

  return {
    ...removeNullishFields(upgradeSmallGooglePhotosInSyncData(merged)),
    transport: result.transport,
  }
}
