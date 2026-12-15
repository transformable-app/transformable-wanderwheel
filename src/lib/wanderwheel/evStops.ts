import type { BasePayload } from 'payload'
import { getCached, setCached } from './cache'
import { haversineM } from './fuel'

export class EvStopsError extends Error {
  constructor(
    message: string,
    public status = 503,
  ) {
    super(message)
  }
}

const getNrelApiKey = (): string => process.env.NREL_API_KEY?.trim() || ''

export const hasNrelApiKey = (): boolean => Boolean(getNrelApiKey())

// User-facing connector labels mapped to NREL AFDC EVConnectorList values.
const REQUEST_CONNECTOR_MAP: Record<'NACS' | 'CCS' | 'J1772', string> = {
  NACS: 'TESLA',
  CCS: 'COMBO',
  J1772: 'J1772',
}

// NREL response connector types mapped back to user-facing labels.
const RESPONSE_CONNECTOR_MAP: Record<string, 'NACS' | 'CCS' | 'CHAdeMO' | 'J1772'> = {
  TESLA: 'NACS',
  SAEJ3400: 'NACS',
  COMBO: 'CCS',
  CCS: 'CCS',
  CHADEMO: 'CHAdeMO',
  J1772: 'J1772',
}

export type EvCharger = {
  id: string // `nrel-<stationId>`; NREL has no Google place_id
  name: string
  address?: string
  point: [number, number]
  distanceFromTargetM: number
  connectors: Array<'NACS' | 'CCS' | 'CHAdeMO' | 'J1772'>
}

function extractConnectors(station: any): EvCharger['connectors'] {
  const found = new Set<EvCharger['connectors'][number]>()
  const push = (value: unknown) => {
    if (typeof value !== 'string') return
    const normalized = value.trim().toUpperCase()
    const label = RESPONSE_CONNECTOR_MAP[normalized]
    if (label) found.add(label)
    else if (normalized.includes('J1772')) found.add('J1772')
  }
  // Modern responses nest connectors; older ones use flat string fields.
  if (Array.isArray(station?.ev_connectors)) {
    for (const connector of station.ev_connectors) {
      push(typeof connector === 'string' ? connector : connector?.type ?? connector?.connector_type)
    }
  }
  for (const key of [
    'EVConnectorList',
    'ev_connector_list',
    'EV Connector Type',
    'EV Level2 Connector Type',
    'EV DC Fast Connector Type',
  ]) {
    const value = station?.[key]
    if (typeof value === 'string') for (const part of value.split(',')) push(part)
  }
  return Array.from(found)
}

function isElectricStation(station: any): boolean {
  if (String(station?.fuel_type || '').toUpperCase() === 'ELECTRIC') return true
  return Boolean(
    station?.ev_level1_evse_num || station?.ev_level2_evse_num || station?.ev_dc_fast_num,
  )
}

function normalizeStation(raw: any, center: [number, number]): EvCharger | null {
  const lat = raw?.latitude
  const lng = raw?.longitude
  if (typeof lat !== 'number' || typeof lng !== 'number') return null
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
    return null
  }
  const point: [number, number] = [Number(lng.toFixed(5)), Number(lat.toFixed(5))]
  const addressParts = [raw.address, raw.city, raw.state, raw.zip].filter(
    (part): part is string => typeof part === 'string' && part.trim().length > 0,
  )
  // NREL reports `distance` in miles from the requested location; fall back to haversine.
  const distanceM =
    typeof raw.distance === 'number' && Number.isFinite(raw.distance) && raw.distance >= 0
      ? Math.round(raw.distance * 1609.34)
      : Math.round(haversineM(center, point))
  return {
    id: `nrel-${raw.id ?? point.join(',')}`,
    name: String(raw.station_name || 'EV charging').trim().slice(0, 120),
    ...(addressParts.length ? { address: addressParts.join(', ').slice(0, 240) } : {}),
    point,
    distanceFromTargetM: distanceM,
    connectors: extractConnectors(raw),
  }
}

export async function findEvChargersNear({
  center,
  radiusM = 10_000,
  connectorTypes,
  payload,
  signal,
}: {
  center: [number, number]
  radiusM?: number
  connectorTypes?: Array<'NACS' | 'CCS' | 'J1772'>
  payload?: BasePayload
  signal?: AbortSignal
}): Promise<EvCharger[]> {
  const apiKey = getNrelApiKey()
  if (!apiKey) {
    throw new EvStopsError('EV charger data is not configured.', 503)
  }

  const connectorKey = (connectorTypes ?? []).slice().sort().join(',') || 'all'
  const cacheKey = `ev:${center[0].toFixed(2)},${center[1].toFixed(2)}:${connectorKey}`

  if (payload) {
    const cached = await getCached<EvCharger[]>(payload, cacheKey)
    if (cached) return cached
  }

  // NREL's radius parameter is in miles; clamp to a sane corridor around the target point.
  const radiusMiles = Math.min(25, Math.max(1, Math.round(radiusM / 1609.34)))
  const url = new URL('https://developer.nrel.gov/api/alt-fuel-stations/v1/nearest.json')
  url.searchParams.set('api_key', apiKey)
  url.searchParams.set('location', `${center[1]},${center[0]}`)
  url.searchParams.set('radius', String(radiusMiles))
  url.searchParams.set('limit', '10')
  if (connectorTypes?.length) {
    url.searchParams.set(
      'EVConnectorList',
      connectorTypes.map((type) => REQUEST_CONNECTOR_MAP[type]).join(','),
    )
  }

  let data: any
  try {
    const res = await fetch(url.toString(), { signal: signal || AbortSignal.timeout(10_000) })
    if (!res.ok) throw new EvStopsError(`EV charger lookup failed (${res.status}).`, 503)
    data = await res.json()
  } catch (err) {
    if (signal?.aborted) throw err
    if (err instanceof EvStopsError) throw err
    throw new EvStopsError('Failed to communicate with the EV charger API.', 503)
  }

  const stations: any[] = Array.isArray(data?.fuel_stations) ? data.fuel_stations : []
  const chargers = stations
    .filter(isElectricStation)
    .map((station) => normalizeStation(station, center))
    .filter((station): station is EvCharger => station !== null)
    .sort((a, b) => a.distanceFromTargetM - b.distanceFromTargetM)

  if (payload && chargers.length) {
    // NREL data is open government data; 30 days of caching is unrestricted.
    await setCached(payload, cacheKey, 'ev', chargers, 86400 * 30)
  }

  return chargers
}