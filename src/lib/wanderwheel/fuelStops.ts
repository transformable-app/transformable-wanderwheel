import type { BasePayload } from 'payload'
import { computeRefuelTargets, haversineM } from './fuel'
import { findEvChargersNear } from './evStops'
import { searchPlacesNearby, type NormalizedPlace } from './places'

export type FuelStation = {
  placeId: string // Google place_id or `nrel-<id>` for EV chargers
  name: string
  address?: string
  point: [number, number]
  distanceFromTargetM: number
  source: 'google_places' | 'nrel'
  connectors?: Array<'NACS' | 'CCS' | 'CHAdeMO' | 'J1772'> // EV chargers only
}

export type ProjectedFuelStop = {
  targetIndex: number
  targetDistanceM: number
  projectedTankFraction: number
  targetPoint: [number, number]
  stations: FuelStation[]
}

export type FuelStopsResult = {
  totalDistanceM: number
  targets: ProjectedFuelStop[]
}

const gasStationOf = (target: [number, number], p: NormalizedPlace): FuelStation => ({
  placeId: p.placeId,
  name: p.name,
  ...(p.address ? { address: p.address } : {}),
  point: p.point,
  distanceFromTargetM: Math.round(haversineM(target, p.point)),
  source: 'google_places',
})

export async function projectFuelStops({
  coordinates,
  tankRangeM,
  reserveFraction,
  startingFuelFraction,
  energyMode = 'gas',
  connectorTypes,
  maxTargets,
  payload,
  signal,
}: {
  coordinates: [number, number][]
  tankRangeM?: number
  reserveFraction?: number
  startingFuelFraction?: number
  energyMode?: 'gas' | 'ev' | 'hybrid'
  connectorTypes?: Array<'NACS' | 'CCS' | 'J1772'>
  maxTargets?: number
  payload?: BasePayload
  signal?: AbortSignal
}): Promise<FuelStopsResult> {
  const { totalDistanceM, targets } = computeRefuelTargets({
    coordinates,
    tankRangeM,
    reserveFraction,
    startingFuelFraction,
  })

  // Bounded for background pre-warming so one trip cannot fan out into many Places calls.
  const limited = maxTargets ? targets.slice(0, Math.max(1, maxTargets)) : targets

  if (!limited.length) {
    return { totalDistanceM, targets: [] }
  }

  const projectedTargets: ProjectedFuelStop[] = []

  for (const target of limited) {
    const stations: FuelStation[] = []

    if (energyMode === 'gas' || energyMode === 'hybrid') {
      try {
        const places = await searchPlacesNearby({
          center: target.targetPoint,
          radiusM: 10000, // 10 km
          includedTypes: ['gas_station'],
          maxResultCount: 5,
          fieldTier: 'essentials',
          payload,
          signal,
        })
        stations.push(...places.map((p) => gasStationOf(target.targetPoint, p)))
      } catch {
        // If Places API fails or is unconfigured, still return the geometric target with no stations
      }
    }

    if (energyMode === 'ev' || energyMode === 'hybrid') {
      try {
        const chargers = await findEvChargersNear({
          center: target.targetPoint,
          radiusM: 10000,
          connectorTypes,
          payload,
          signal,
        })
        stations.push(
          ...chargers.map((charger) => ({
            placeId: charger.id,
            name: charger.name,
            ...(charger.address ? { address: charger.address } : {}),
            point: charger.point,
            distanceFromTargetM: charger.distanceFromTargetM,
            source: 'nrel' as const,
            connectors: charger.connectors,
          })),
        )
      } catch {
        // NREL key missing or API failure: keep whatever gas stations were found.
      }
    }

    stations.sort((a, b) => a.distanceFromTargetM - b.distanceFromTargetM)

    projectedTargets.push({
      targetIndex: target.targetIndex,
      targetDistanceM: target.targetDistanceM,
      projectedTankFraction: target.projectedTankFraction,
      targetPoint: target.targetPoint,
      stations: stations.slice(0, energyMode === 'hybrid' ? 4 : 3),
    })
  }

  return {
    totalDistanceM,
    targets: projectedTargets,
  }
}