export type ProgressDay = { id: string; center: [number, number] }
export type GPSFix = {
  latitude: number
  longitude: number
  accuracy: number | null
  speed: number | null
  timestamp: number
}
export type AcceptedFix = { distanceM: number; arrivedDayId?: string }
export type PreviousFix = GPSFix

const EARTH_RADIUS_M = 6_371_000
const ARRIVAL_RADIUS_M = 150
const MIN_ACCURACY_M = 50
const MIN_MOVEMENT_M = 12
const MAX_SPEED_MPS = 55
const MIN_TRAVEL_SPEED_MPS = 2.5
const MAX_SEGMENT_GAP_MS = 15 * 60_000

export function distanceBetweenM(a: [number, number], b: [number, number]): number {
  const rad = (n: number) => (n * Math.PI) / 180
  const dLat = rad(b[1] - a[1])
  const dLng = rad(b[0] - a[0])
  const lat1 = rad(a[1])
  const lat2 = rad(b[1])
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2
  return 2 * EARTH_RADIUS_M * Math.asin(Math.sqrt(Math.min(1, h)))
}

/** Filters inaccurate, stale, stationary and physically implausible GPS fixes. */
export function acceptGPSFix(
  previous: PreviousFix | null,
  current: GPSFix,
  days: ProgressDay[],
  arrivedDayIds: string[] = [],
  currentDayId?: string | null,
): AcceptedFix | null {
  if (!Number.isFinite(current.latitude) || !Number.isFinite(current.longitude)) return null
  if (current.accuracy != null && current.accuracy > MIN_ACCURACY_M) return null
  if (previous && current.timestamp <= previous.timestamp) return null

  const point: [number, number] = [current.longitude, current.latitude]
  const distanceM = previous ? distanceBetweenM([previous.longitude, previous.latitude], point) : 0
  const arrived = new Set(arrivedDayIds)
  // Only detect the active day; a later day with the same center must not be
  // marked complete while the traveler is still on an earlier day.
  const day = days.find(
    (candidate) =>
      candidate.id === currentDayId &&
      !arrived.has(candidate.id) &&
      previous &&
      current.timestamp - previous.timestamp <= 5 * 60_000 &&
      distanceBetweenM(point, candidate.center) <= ARRIVAL_RADIUS_M &&
      distanceBetweenM([previous.longitude, previous.latitude], candidate.center) <=
        ARRIVAL_RADIUS_M,
  )
  if (previous) {
    const seconds = (current.timestamp - previous.timestamp) / 1000
    if (seconds <= 0 || current.timestamp - previous.timestamp > MAX_SEGMENT_GAP_MS) return null
    const speed = distanceM / seconds
    if (speed > MAX_SPEED_MPS) return null
    if (
      speed < MIN_TRAVEL_SPEED_MPS ||
      distanceM < MIN_MOVEMENT_M ||
      (current.speed != null && current.speed >= 0 && current.speed < MIN_TRAVEL_SPEED_MPS)
    )
      return day ? { distanceM: 0, arrivedDayId: day.id } : null
    if (current.speed != null && current.speed > MAX_SPEED_MPS) return null
  }

  return { distanceM: Math.round(distanceM), ...(day ? { arrivedDayId: day.id } : {}) }
}

export function shouldTrackProgress(
  settings?: {
    mode?: string
    paused?: boolean
    autoUpdateDistance?: boolean
    autoCompleteTrip?: boolean
    autoDetectArrivals?: boolean
  } | null,
): boolean {
  return (
    settings?.mode === 'gps' &&
    !settings.paused &&
    Boolean(settings.autoUpdateDistance || settings.autoDetectArrivals || settings.autoCompleteTrip)
  )
}
