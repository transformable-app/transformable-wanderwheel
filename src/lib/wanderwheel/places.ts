import type { BasePayload } from 'payload'
import { getCached, setCached } from './cache'

export class PlacesError extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message)
  }
}

const getPlacesApiKey = (): string => process.env.GOOGLE_MAPS_API_KEY?.trim() || ''

export const hasPlacesApiKey = (): boolean => Boolean(getPlacesApiKey())

export type NormalizedPlace = {
  placeId: string
  name: string
  address?: string
  point: [number, number]
  types?: string[]
  rating?: number
  websiteUri?: string
  editorialSummary?: string
}

const ESSENTIALS_MASK =
  'places.id,places.displayName,places.location,places.formattedAddress,places.types'

const PRO_MASK =
  'places.id,places.displayName,places.location,places.formattedAddress,places.types,places.rating,places.websiteUri'

function normalizePlace(raw: any): NormalizedPlace | null {
  if (!raw || typeof raw.id !== 'string') return null
  const name =
    typeof raw.displayName === 'object' && raw.displayName?.text
      ? String(raw.displayName.text).trim()
      : typeof raw.name === 'string'
        ? raw.name.trim()
        : ''
  const lat = raw.location?.latitude
  const lng = raw.location?.longitude
  if (
    typeof lat !== 'number' ||
    typeof lng !== 'number' ||
    !Number.isFinite(lat) ||
    !Number.isFinite(lng) ||
    lat < -90 ||
    lat > 90 ||
    lng < -180 ||
    lng > 180
  ) {
    return null
  }

  return {
    placeId: raw.id,
    name: name || 'Point of Interest',
    ...(raw.formattedAddress ? { address: String(raw.formattedAddress).trim() } : {}),
    point: [Number(lng.toFixed(5)), Number(lat.toFixed(5))],
    ...(Array.isArray(raw.types) ? { types: raw.types.map(String) } : {}),
    ...(typeof raw.rating === 'number' ? { rating: raw.rating } : {}),
    ...(raw.websiteUri ? { websiteUri: String(raw.websiteUri) } : {}),
    ...(raw.editorialSummary?.text ? { editorialSummary: String(raw.editorialSummary.text) } : {}),
  }
}

export async function searchPlacesNearby({
  center,
  radiusM,
  includedTypes,
  maxResultCount = 5,
  fieldTier = 'essentials',
  payload,
  signal,
}: {
  center: [number, number]
  radiusM: number
  includedTypes?: string[]
  maxResultCount?: number
  fieldTier?: 'essentials' | 'pro'
  payload?: BasePayload
  signal?: AbortSignal
}): Promise<NormalizedPlace[]> {
  const apiKey = getPlacesApiKey()
  if (!apiKey) {
    throw new PlacesError('Places API is not configured.', 503)
  }

  const cacheKey =
    payload &&
    `places:nearby:${center[0].toFixed(3)},${center[1].toFixed(3)}:${Math.round(radiusM)}:${includedTypes?.sort().join(',') || 'all'}:${fieldTier}`

  if (payload && cacheKey) {
    const cached = await getCached<NormalizedPlace[]>(payload, cacheKey)
    if (cached) return cached
  }

  const url = 'https://places.googleapis.com/v1/places:searchNearby'
  const fieldMask = fieldTier === 'pro' ? PRO_MASK : ESSENTIALS_MASK

  let res: Response
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Goog-Api-Key': apiKey,
        'X-Goog-FieldMask': fieldMask,
      },
      body: JSON.stringify({
        locationRestriction: {
          circle: {
            center: { latitude: center[1], longitude: center[0] },
            radius: Math.min(50000, Math.max(100, radiusM)),
          },
        },
        ...(includedTypes?.length ? { includedTypes } : {}),
        maxResultCount: Math.min(20, Math.max(1, maxResultCount)),
      }),
      signal: signal || AbortSignal.timeout(15000),
    })
  } catch (err) {
    if (signal?.aborted) throw err
    throw new PlacesError('Failed to communicate with Places API.', 503)
  }

  if (!res.ok) {
    const text = await res.text().catch(() => '')
    throw new PlacesError(`Places API error (${res.status}): ${text.slice(0, 300)}`, 503)
  }

  const data = (await res.json().catch(() => ({}))) as { places?: unknown[] }
  const places = Array.isArray(data.places)
    ? (data.places.map(normalizePlace).filter(Boolean) as NormalizedPlace[])
    : []

  if (payload && cacheKey && places.length) {
    await setCached(payload, cacheKey, 'places', places, 86400 * 7)
  }

  return places
}

export async function searchPlacesAlongRoute({
  textQuery,
  encodedPolyline,
  includedType,
  maxResultCount = 10,
  payload,
  signal,
}: {
  textQuery: string
  encodedPolyline: string
  includedType?: string
  maxResultCount?: number
  payload?: BasePayload
  signal?: AbortSignal
}): Promise<NormalizedPlace[]> {
  const apiKey = getPlacesApiKey()
  if (!apiKey) {
    throw new PlacesError('Places API is not configured.', 503)
  }

  const cacheKey =
    payload &&
    `places:along-route:${textQuery}:${includedType || 'none'}:${encodedPolyline.slice(0, 40)}`

  if (payload && cacheKey) {
    const cached = await getCached<NormalizedPlace[]>(payload, cacheKey)
    if (cached) return cached
  }

  const url = 'https://places.googleapis.com/v1/places:searchText'
  let res: Response
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Goog-Api-Key': apiKey,
        'X-Goog-FieldMask': ESSENTIALS_MASK,
      },
      body: JSON.stringify({
        textQuery,
        maxResultCount: Math.min(20, Math.max(1, maxResultCount)),
        searchAlongRouteParameters: {
          polyline: {
            encodedPolyline,
          },
        },
        ...(includedType ? { includedType } : {}),
      }),
      signal: signal || AbortSignal.timeout(15000),
    })
  } catch (err) {
    if (signal?.aborted) throw err
    throw new PlacesError('Failed to communicate with Places API.', 503)
  }

  if (!res.ok) {
    const text = await res.text().catch(() => '')
    throw new PlacesError(
      `Places API along-route error (${res.status}): ${text.slice(0, 300)}`,
      503,
    )
  }

  const data = (await res.json().catch(() => ({}))) as { places?: unknown[] }
  const places = Array.isArray(data.places)
    ? (data.places.map(normalizePlace).filter(Boolean) as NormalizedPlace[])
    : []

  if (payload && cacheKey && places.length) {
    await setCached(payload, cacheKey, 'places', places, 86400 * 3)
  }

  return places
}

export async function getPlaceDetails(
  placeId: string,
  fieldTier: 'essentials' | 'pro' | 'enterprise' = 'pro',
  payload?: BasePayload,
  signal?: AbortSignal,
): Promise<NormalizedPlace> {
  const apiKey = getPlacesApiKey()
  if (!apiKey) {
    throw new PlacesError('Places API is not configured.', 503)
  }

  const cacheKey = payload && `place-detail:${placeId}:${fieldTier}`
  if (payload && cacheKey) {
    const cached = await getCached<NormalizedPlace>(payload, cacheKey)
    if (cached) return cached
  }

  const fieldMask =
    fieldTier === 'enterprise'
      ? 'id,displayName,location,formattedAddress,types,rating,websiteUri,editorialSummary,regularOpeningHours,reviews'
      : fieldTier === 'pro'
        ? 'id,displayName,location,formattedAddress,types,rating,websiteUri,editorialSummary'
        : 'id,displayName,location,formattedAddress,types'

  const url = `https://places.googleapis.com/v1/places/${encodeURIComponent(placeId)}`

  let res: Response
  try {
    res = await fetch(url, {
      method: 'GET',
      headers: {
        'Content-Type': 'application/json',
        'X-Goog-Api-Key': apiKey,
        'X-Goog-FieldMask': fieldMask,
      },
      signal: signal || AbortSignal.timeout(10000),
    })
  } catch (err) {
    if (signal?.aborted) throw err
    throw new PlacesError('Failed to communicate with Places API.', 503)
  }

  if (!res.ok) {
    if (res.status === 404) throw new PlacesError('Place not found.', 404)
    const text = await res.text().catch(() => '')
    throw new PlacesError(`Places API error (${res.status}): ${text.slice(0, 300)}`, 503)
  }

  const raw = await res.json()
  const normalized = normalizePlace(raw)
  if (!normalized) {
    throw new PlacesError('Place response could not be normalized.', 502)
  }

  if (payload && cacheKey) {
    await setCached(payload, cacheKey, 'place-detail', normalized, 86400)
  }

  return normalized
}

// Text Search has no bicycle-trail type. Limit it to a local rectangle and
// require a cycling-specific name before treating a result as a ride.
export async function searchBikeTrails(center: [number, number], signal: AbortSignal) {
  const [lng, lat] = center
  const dx = Math.min(180, 0.46 / Math.cos((lat * Math.PI) / 180))
  const response = await fetch('https://places.googleapis.com/v1/places:searchText', {
    method: 'POST',
    signal,
    headers: {
      'Content-Type': 'application/json',
      'X-Goog-Api-Key': getPlacesApiKey(),
      'X-Goog-FieldMask': ESSENTIALS_MASK,
    },
    body: JSON.stringify({
      textQuery: 'bicycle trails, paved bike paths and gravel rail trails',
      maxResultCount: 20,
      locationRestriction: {
        rectangle: {
          low: { latitude: Math.max(-90, lat - 0.46), longitude: Math.max(-180, lng - dx) },
          high: { latitude: Math.min(90, lat + 0.46), longitude: Math.min(180, lng + dx) },
        },
      },
    }),
  })
  if (!response.ok) throw new PlacesError('Bicycle trail search failed', response.status)
  const data = (await response.json()) as { places?: unknown[] }
  return (data.places ?? [])
    .map(normalizePlace)
    .filter(
      (p): p is NormalizedPlace =>
        !!p &&
        /\b(bike|biking|bicycle|cycling|mtb|bikeway|cycleway|rail[ -]?trail|multi[ -]?use)\b/i.test(
          p.name,
        ) &&
        /\b(trails?|trailheads?|paths?|greenway|bikeway|cycleway|railtrail)\b/i.test(p.name) &&
        !/\b(rentals?|shop|store|repair|hiking only)\b/i.test(p.name),
    )
}
