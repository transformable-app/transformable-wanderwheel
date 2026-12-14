import { placeMatch, point, zone, type PlaceMatch } from './schema'

type OpenMeteoPlace = {
  id?: unknown
  name?: unknown
  admin1?: unknown
  admin2?: unknown
  country?: unknown
  country_code?: unknown
  latitude?: unknown
  longitude?: unknown
  timezone?: unknown
}

export class GeocodingError extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message)
  }
}

function normalizePlace(raw: OpenMeteoPlace): PlaceMatch | null {
  if (
    !raw ||
    typeof raw.id !== 'number' ||
    !Number.isSafeInteger(raw.id) ||
    raw.id <= 0 ||
    typeof raw.name !== 'string' ||
    typeof raw.latitude !== 'number' ||
    typeof raw.longitude !== 'number' ||
    !point.safeParse([raw.longitude, raw.latitude]).success
  ) {
    return null
  }
  const name = raw.name.trim().slice(0, 100)
  if (!name) return null
  const admin1 = typeof raw.admin1 === 'string' ? raw.admin1.trim() : ''
  const country = typeof raw.country === 'string' ? raw.country.trim() : ''
  const countryCode = typeof raw.country_code === 'string' ? raw.country_code.trim() : ''
  const region = (admin1 || country || countryCode || name).slice(0, 100)
  const admin2 = typeof raw.admin2 === 'string' ? raw.admin2.trim().slice(0, 100) : ''
  const timeZone =
    typeof raw.timezone === 'string' && zone.safeParse(raw.timezone).success
      ? raw.timezone
      : undefined
  const parsed = placeMatch.safeParse({
    id: raw.id,
    name,
    region,
    ...(admin2 ? { admin2 } : {}),
    ...(countryCode ? { countryCode: countryCode.slice(0, 10) } : {}),
    ...(country ? { country: country.slice(0, 100) } : {}),
    latitude: raw.latitude,
    longitude: raw.longitude,
    ...(timeZone ? { timeZone } : {}),
  })
  return parsed.success ? parsed.data : null
}

async function fetchGeocoding<T>(path: string): Promise<T> {
  const apiKey = process.env.OPEN_METEO_API_KEY
  const host = apiKey ? 'customer-geocoding-api.open-meteo.com' : 'geocoding-api.open-meteo.com'
  const url = new URL(path, `https://${host}`)
  if (apiKey) url.searchParams.set('apikey', apiKey)
  try {
    const response = await fetch(url, {
      signal: AbortSignal.timeout(8000),
      redirect: 'error',
      next: { revalidate: 86400 },
    })
    if (!response.ok) throw new Error('Location lookup failed')
    return (await response.json()) as T
  } catch {
    throw new GeocodingError('Location search is temporarily unavailable. Please try again.', 503)
  }
}

export async function searchPlaces(query: unknown): Promise<PlaceMatch[]> {
  if (typeof query !== 'string')
    throw new GeocodingError('Enter a city or ZIP code (2–100 characters).')
  const trimmed = query.trim()
  if (trimmed.length < 2 || trimmed.length > 100)
    throw new GeocodingError('Enter a city or ZIP code (2–100 characters).')
  const params = new URLSearchParams({
    name: trimmed,
    count: '10',
    language: 'en',
  })
  const result = await fetchGeocoding<{ results?: OpenMeteoPlace[] }>(`/v1/search?${params}`)
  return (result.results ?? [])
    .map(normalizePlace)
    .filter((place): place is PlaceMatch => place !== null)
}
