import type { BusinessProfileSyncData } from './types'
import { parseBusinessProfile } from './parseBusinessProfile'

type JsonObject = Record<string, unknown>

const decodeHTML = (value: string): string =>
  value
    .replaceAll('&quot;', '"')
    .replaceAll('&#34;', '"')
    .replaceAll('&#39;', "'")
    .replaceAll('&amp;', '&')
    .replaceAll('&nbsp;', ' ')
    .replaceAll('\u00a0', ' ')

const getString = (value: unknown): string | undefined => {
  if (typeof value !== 'string') return undefined
  const trimmed = decodeHTML(value).trim()
  return trimmed || undefined
}

const getNumber = (value: unknown): number | undefined =>
  typeof value === 'number' && Number.isFinite(value) ? value : undefined

const getObject = (value: unknown): JsonObject | undefined =>
  value && typeof value === 'object' && !Array.isArray(value) ? (value as JsonObject) : undefined

const getArray = (value: unknown): unknown[] | undefined =>
  Array.isArray(value) ? value : undefined

const extractJsonLdObjects = (rawText: string): JsonObject[] => {
  const matches = rawText.matchAll(
    /<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi,
  )
  const objects: JsonObject[] = []

  for (const match of matches) {
    const rawJSON = match[1]?.trim()
    if (!rawJSON) continue

    try {
      const parsed = JSON.parse(decodeHTML(rawJSON)) as unknown
      const candidates = Array.isArray(parsed) ? parsed : [parsed]

      for (const candidate of candidates) {
        const object = getObject(candidate)
        if (object) objects.push(object)
      }
    } catch {
      // Ignore malformed JSON-LD blocks. Google profile pages often contain multiple scripts.
    }
  }

  return objects
}

const isBusinessSchema = (schema: JsonObject): boolean => {
  const type = schema['@type']
  if (typeof type === 'string') {
    return /business|restaurant|store|organization|localbusiness/i.test(type)
  }
  if (Array.isArray(type)) {
    return type.some((entry) => typeof entry === 'string' && isBusinessSchema({ '@type': entry }))
  }
  return false
}

const getAddress = (schema: JsonObject): string | undefined => {
  const address = schema.address
  if (typeof address === 'string') return getString(address)

  const addressObject = getObject(address)
  if (!addressObject) return undefined

  return [
    getString(addressObject.streetAddress),
    getString(addressObject.addressLocality),
    getString(addressObject.addressRegion),
    getString(addressObject.postalCode),
  ]
    .filter(Boolean)
    .join(', ')
}

const getCategories = (schema: JsonObject): string[] | undefined => {
  const type = schema['@type']
  const rawTypes = Array.isArray(type) ? type : [type]
  const categories = rawTypes
    .map((entry) => getString(entry))
    .filter((entry): entry is string => Boolean(entry) && entry !== 'LocalBusiness')

  return normalizeCategories(categories)
}

const normalizeCategories = (categories?: string[]): string[] | undefined => {
  const normalized: string[] = []
  const seen = new Set<string>()

  for (const category of categories ?? []) {
    const trimmed = category.trim()
    const key = trimmed.toLowerCase()
    if (!trimmed || seen.has(key)) continue

    seen.add(key)
    normalized.push(trimmed)
  }

  return normalized.length ? normalized : undefined
}

const isRestaurantProfile = (categories?: string[]): boolean =>
  Boolean(categories?.some((category) => /restaurant|bar|brewery|taproom|taphouse/i.test(category)))

const buildURLFromWebsite = (website: string | undefined, pathname: string): string | undefined => {
  if (!website) return undefined

  try {
    return new URL(pathname, website).toString()
  } catch {
    return undefined
  }
}

export const normalizeBusinessProfile = ({
  maxPhotos,
  maxReviews,
  rawText,
  sourceUrl,
}: {
  maxPhotos?: number
  maxReviews?: number
  rawText: string
  sourceUrl?: string
}): BusinessProfileSyncData => {
  const schema = extractJsonLdObjects(rawText).find(isBusinessSchema)
  const aggregateRating = getObject(schema?.aggregateRating)
  const parsed = parseBusinessProfile({ maxPhotos, maxReviews, rawText })
  const parsedLocation = parsed.location
  const parsedRating = parsed.rating
  const categories = schema ? getCategories(schema) : normalizeCategories(parsed.identity?.categories)
  const website = getString(schema?.url) ?? parsed.contact?.website
  const menuUrl =
    parsed.contact?.menuUrl ??
    (isRestaurantProfile(categories) ? buildURLFromWebsite(website, '/menu/') : undefined)

  return {
    contact: {
      appointmentUrl: parsed.contact?.appointmentUrl,
      menuUrl,
      phone: getString(schema?.telephone) ?? parsed.contact?.phone,
      website,
    },
    fetchedAt: new Date().toISOString(),
    hours: parsed.hours,
    identity: {
      categories,
      description: getString(schema?.description) ?? parsed.identity?.description,
      name: getString(schema?.name) ?? parsed.identity?.name,
    },
    location: {
      address: (schema ? getAddress(schema) : undefined) ?? parsedLocation?.address,
      coordinates: parsedLocation?.coordinates,
      mapsUrl: sourceUrl,
    },
    menus: parsed.menus,
    photos: parsed.photos,
    popularTimes: parsed.popularTimes,
    rating: {
      count:
        getNumber(aggregateRating?.reviewCount) ??
        getNumber(aggregateRating?.ratingCount) ??
        parsedRating?.count,
      distribution: parsedRating?.distribution,
      value: getNumber(aggregateRating?.ratingValue) ?? parsedRating?.value,
    },
    reviews: parsed.reviews,
    services: parsed.services,
  }
}
