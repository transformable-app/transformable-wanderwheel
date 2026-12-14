import { createHash } from 'node:crypto'
import type { BasePayload } from 'payload'
import { getCached, setCached } from './cache'
import { line, point } from './schema'

type GoogleDirectionsLeg = {
  distance?: { value?: unknown }
  duration?: { value?: unknown }
}

type GoogleDirectionsRoute = {
  overview_polyline?: { points?: unknown }
  legs?: GoogleDirectionsLeg[]
}

type GoogleDirectionsResponse = {
  status?: unknown
  routes?: GoogleDirectionsRoute[]
}

export type DirectionsResult = {
  route: {
    type: 'LineString'
    coordinates: [number, number][]
  }
  distanceM: number
  durationS: number
}

export class DirectionsError extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message)
  }
}

const MAX_POINTS_PER_REQUEST = 27
const MAX_LINE_COORDINATES = 20000

const getGoogleMapsAPIKey = (): string => process.env.GOOGLE_MAPS_API_KEY?.trim() || ''

export const hasGoogleMapsApiKey = (): boolean => Boolean(getGoogleMapsAPIKey())

const samePoint = (a: [number, number], b: [number, number]) =>
  Math.abs(a[0] - b[0]) < 1e-6 && Math.abs(a[1] - b[1]) < 1e-6

export function dedupeConsecutivePoints(points: [number, number][]): [number, number][] {
  const result: [number, number][] = []
  for (const p of points) {
    if (!result.length || !samePoint(result[result.length - 1], p)) {
      result.push(p)
    }
  }
  return result
}

function encodeSignedValue(value: number): string {
  let v = value < 0 ? ~(value << 1) : value << 1
  let str = ''
  while (v >= 0x20) {
    str += String.fromCharCode((0x20 | (v & 0x1f)) + 63)
    v >>= 5
  }
  str += String.fromCharCode(v + 63)
  return str
}

export function encodePolyline(coordinates: [number, number][]): string {
  let str = ''
  let prevLat = 0
  let prevLng = 0

  for (const [lng, lat] of coordinates) {
    const roundLat = Math.round(lat * 1e5)
    const roundLng = Math.round(lng * 1e5)

    str += encodeSignedValue(roundLat - prevLat)
    str += encodeSignedValue(roundLng - prevLng)

    prevLat = roundLat
    prevLng = roundLng
  }

  return str
}

export function decodePolyline(encoded: string): [number, number][] {
  const coordinates: [number, number][] = []
  let index = 0
  let lat = 0
  let lng = 0

  while (index < encoded.length) {
    let shift = 0
    let result = 0
    let byte = 0

    do {
      if (index >= encoded.length) return coordinates
      byte = encoded.charCodeAt(index++) - 63
      if (byte < 0) throw new DirectionsError('Invalid polyline data.', 503)
      result |= (byte & 0x1f) << shift
      shift += 5
    } while (byte >= 0x20)

    const dLat = result & 1 ? ~(result >> 1) : result >> 1
    lat += dLat

    shift = 0
    result = 0

    do {
      if (index >= encoded.length) return coordinates
      byte = encoded.charCodeAt(index++) - 63
      if (byte < 0) throw new DirectionsError('Invalid polyline data.', 503)
      result |= (byte & 0x1f) << shift
      shift += 5
    } while (byte >= 0x20)

    const dLng = result & 1 ? ~(result >> 1) : result >> 1
    lng += dLng

    const decodedLng = Number((lng * 1e-5).toFixed(5))
    const decodedLat = Number((lat * 1e-5).toFixed(5))
    if (!point.safeParse([decodedLng, decodedLat]).success) {
      throw new DirectionsError('Invalid route coordinates received.', 503)
    }
    coordinates.push([decodedLng, decodedLat])
  }

  return coordinates
}

function downsampleCoordinates(
  coords: [number, number][],
  maxPoints = MAX_LINE_COORDINATES,
): [number, number][] {
  if (coords.length <= maxPoints) return coords
  const sampled: [number, number][] = [coords[0]]
  const step = (coords.length - 1) / (maxPoints - 1)
  for (let i = 1; i < maxPoints - 1; i++) {
    sampled.push(coords[Math.round(i * step)])
  }
  sampled.push(coords[coords.length - 1])
  return sampled
}

async function fetchDirectionsChunk(
  chunk: [number, number][],
  apiKey: string,
  signal?: AbortSignal,
): Promise<{ coordinates: [number, number][]; distanceM: number; durationS: number }> {
  const origin = chunk[0]
  const destination = chunk[chunk.length - 1]
  const intermediates = chunk.slice(1, -1)

  const url = new URL('https://maps.googleapis.com/maps/api/directions/json')
  url.searchParams.set('origin', `${origin[1]},${origin[0]}`)
  url.searchParams.set('destination', `${destination[1]},${destination[0]}`)
  if (intermediates.length) {
    url.searchParams.set(
      'waypoints',
      intermediates.map(([lng, lat]) => `${lat},${lng}`).join('|'),
    )
  }
  url.searchParams.set('mode', 'driving')
  url.searchParams.set('units', 'metric')
  url.searchParams.set('key', apiKey)

  const timeout = AbortSignal.timeout(10000)
  const combinedSignal = signal ? AbortSignal.any([signal, timeout]) : timeout

  let response: Response
  try {
    response = await fetch(url, {
      signal: combinedSignal,
      redirect: 'error',
    })
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError' && signal?.aborted) {
      throw error
    }
    throw new DirectionsError('Driving directions are temporarily unavailable.', 503)
  }

  if (!response.ok) {
    throw new DirectionsError('Driving directions are temporarily unavailable.', 503)
  }

  let data: GoogleDirectionsResponse
  try {
    data = (await response.json()) as GoogleDirectionsResponse
  } catch {
    throw new DirectionsError('Driving directions are temporarily unavailable.', 503)
  }

  if (data.status === 'ZERO_RESULTS' || data.status === 'NOT_FOUND') {
    throw new DirectionsError('No driving route found between these places.', 422)
  }

  if (data.status !== 'OK' || !Array.isArray(data.routes) || !data.routes.length) {
    throw new DirectionsError('Driving directions are temporarily unavailable.', 503)
  }

  const best = data.routes[0]
  const encoded = best?.overview_polyline?.points
  if (typeof encoded !== 'string' || !encoded) {
    throw new DirectionsError('Driving directions are temporarily unavailable.', 503)
  }

  const decoded = decodePolyline(encoded)
  const coordinates = decoded.length >= 2 ? decoded : [origin, destination]

  let distanceM = 0
  let durationS = 0
  for (const leg of best.legs ?? []) {
    if (typeof leg.distance?.value === 'number' && Number.isFinite(leg.distance.value)) {
      distanceM += Math.max(0, leg.distance.value)
    }
    if (typeof leg.duration?.value === 'number' && Number.isFinite(leg.duration.value)) {
      durationS += Math.max(0, leg.duration.value)
    }
  }

  return { coordinates, distanceM, durationS }
}

export async function fetchDirectionsRoute(
  points: [number, number][],
  options?: { signal?: AbortSignal; payload?: BasePayload },
): Promise<DirectionsResult> {
  const apiKey = getGoogleMapsAPIKey()
  if (!apiKey) {
    throw new DirectionsError('Driving directions are not configured.', 503)
  }

  if (!Array.isArray(points) || points.some((p) => !point.safeParse(p).success)) {
    throw new DirectionsError('Invalid route coordinates.', 422)
  }

  const deduped = dedupeConsecutivePoints(points)
  if (deduped.length < 2) {
    throw new DirectionsError('At least two distinct route points are required.', 422)
  }

  let cacheKey = ''
  if (options?.payload) {
    cacheKey =
      'route:' +
      createHash('sha256')
        .update(deduped.map(([lng, lat]) => `${lng.toFixed(4)},${lat.toFixed(4)}`).join(';'))
        .digest('hex')
    const cached = await getCached<DirectionsResult>(options.payload, cacheKey)
    if (cached) return cached
  }

  const chunks: [number, number][][] = []
  for (let i = 0; i < deduped.length - 1; i += MAX_POINTS_PER_REQUEST - 1) {
    chunks.push(deduped.slice(i, i + MAX_POINTS_PER_REQUEST))
  }

  const coordinates: [number, number][] = []
  let totalDistanceM = 0
  let totalDurationS = 0

  for (const chunk of chunks) {
    const result = await fetchDirectionsChunk(chunk, apiKey, options?.signal)
    totalDistanceM += result.distanceM
    totalDurationS += result.durationS
    for (const coord of result.coordinates) {
      if (!coordinates.length || !samePoint(coordinates[coordinates.length - 1], coord)) {
        coordinates.push(coord)
      }
    }
  }

  const bounded = downsampleCoordinates(coordinates.length >= 2 ? coordinates : deduped)
  const route = line.parse({
    type: 'LineString',
    coordinates: bounded,
  })

  const result: DirectionsResult = {
    route,
    distanceM: Math.round(totalDistanceM),
    durationS: Math.round(totalDurationS),
  }

  if (options?.payload && cacheKey) {
    await setCached(options.payload, cacheKey, 'route', result, 86400 * 7)
  }

  return result
}

export async function tryFetchDirectionsRoute(
  points: [number, number][],
  options?: { signal?: AbortSignal; payload?: BasePayload },
): Promise<DirectionsResult | null> {
  if (!hasGoogleMapsApiKey()) return null
  try {
    return await fetchDirectionsRoute(points, options)
  } catch {
    return null
  }
}
