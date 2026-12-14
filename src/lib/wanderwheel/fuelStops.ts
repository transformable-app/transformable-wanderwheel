import type { BasePayload } from 'payload'
import { computeRefuelTargets, haversineM } from './fuel'
import { searchPlacesNearby, type NormalizedPlace } from './places'

export type ProjectedFuelStop = {
  targetIndex: number
  targetDistanceM: number
  projectedTankFraction: number
  targetPoint: [number, number]
  stations: Array<{
    placeId: string
    name: string
    address?: string
    point: [number, number]
    distanceFromTargetM: number
  }>
}

export type FuelStopsResult = {
  totalDistanceM: number
  targets: ProjectedFuelStop[]
}

export async function projectFuelStops({
  coordinates,
  tankRangeM,
  reserveFraction,
  startingFuelFraction,
  payload,
  signal,
}: {
  coordinates: [number, number][]
  tankRangeM?: number
  reserveFraction?: number
  startingFuelFraction?: number
  payload?: BasePayload
  signal?: AbortSignal
}): Promise<FuelStopsResult> {
  const { totalDistanceM, targets } = computeRefuelTargets({
    coordinates,
    tankRangeM,
    reserveFraction,
    startingFuelFraction,
  })

  if (!targets.length) {
    return { totalDistanceM, targets: [] }
  }

  const projectedTargets: ProjectedFuelStop[] = []

  for (const target of targets) {
    let places: NormalizedPlace[] = []
    try {
      places = await searchPlacesNearby({
        center: target.targetPoint,
        radiusM: 10000, // 10 km
        includedTypes: ['gas_station'],
        maxResultCount: 5,
        fieldTier: 'essentials',
        payload,
        signal,
      })
    } catch {
      // If Places API fails or is unconfigured, still return the geometric target with empty stations
      places = []
    }

    const stations = places
      .map((p) => ({
        placeId: p.placeId,
        name: p.name,
        address: p.address,
        point: p.point,
        distanceFromTargetM: Math.round(haversineM(target.targetPoint, p.point)),
      }))
      .sort((a, b) => a.distanceFromTargetM - b.distanceFromTargetM)
      .slice(0, 3)

    projectedTargets.push({
      targetIndex: target.targetIndex,
      targetDistanceM: target.targetDistanceM,
      projectedTankFraction: target.projectedTankFraction,
      targetPoint: target.targetPoint,
      stations,
    })
  }

  return {
    totalDistanceM,
    targets: projectedTargets,
  }
}
