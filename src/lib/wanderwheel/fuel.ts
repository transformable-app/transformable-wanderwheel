export function haversineM(a: [number, number], b: [number, number]): number {
  const R = 6371000 // meters
  const toRad = (deg: number) => (deg * Math.PI) / 180
  const dLat = toRad(b[1] - a[1])
  const dLng = toRad(b[0] - a[0])
  const lat1 = toRad(a[1])
  const lat2 = toRad(b[1])
  const sinDLat = Math.sin(dLat / 2)
  const sinDLng = Math.sin(dLng / 2)
  const x = sinDLat * sinDLat + Math.cos(lat1) * Math.cos(lat2) * sinDLng * sinDLng
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(x)))
}

export type SampledPoint = {
  targetDistanceM: number
  point: [number, number]
}

export function samplePolylineAtDistances(
  coordinates: [number, number][],
  targetDistancesM: number[],
): {
  totalDistanceM: number
  sampledPoints: SampledPoint[]
} {
  if (coordinates.length < 2) {
    return { totalDistanceM: 0, sampledPoints: [] }
  }

  // Calculate cumulative distances along coordinates
  let totalDistanceM = 0
  const segmentDistances: number[] = []
  for (let i = 0; i < coordinates.length - 1; i++) {
    const d = haversineM(coordinates[i], coordinates[i + 1])
    segmentDistances.push(d)
    totalDistanceM += d
  }

  const sortedTargets = [...targetDistancesM].sort((a, b) => a - b)
  const sampledPoints: SampledPoint[] = []

  let currentDist = 0
  let segIndex = 0

  for (const target of sortedTargets) {
    if (target <= 0) {
      sampledPoints.push({ targetDistanceM: 0, point: coordinates[0] })
      continue
    }
    if (target >= totalDistanceM) {
      sampledPoints.push({
        targetDistanceM: totalDistanceM,
        point: coordinates[coordinates.length - 1],
      })
      continue
    }

    while (
      segIndex < segmentDistances.length &&
      currentDist + segmentDistances[segIndex] < target
    ) {
      currentDist += segmentDistances[segIndex]
      segIndex++
    }

    if (segIndex >= segmentDistances.length) {
      sampledPoints.push({
        targetDistanceM: totalDistanceM,
        point: coordinates[coordinates.length - 1],
      })
      continue
    }

    const segLength = segmentDistances[segIndex]
    const p1 = coordinates[segIndex]
    const p2 = coordinates[segIndex + 1]

    if (segLength <= 0) {
      sampledPoints.push({ targetDistanceM: target, point: p1 })
      continue
    }

    const ratio = Math.max(0, Math.min(1, (target - currentDist) / segLength))
    const lng = Number((p1[0] + ratio * (p2[0] - p1[0])).toFixed(5))
    const lat = Number((p1[1] + ratio * (p2[1] - p1[1])).toFixed(5))

    sampledPoints.push({ targetDistanceM: Math.round(target), point: [lng, lat] })
  }

  return {
    totalDistanceM: Math.round(totalDistanceM),
    sampledPoints,
  }
}

export type RefuelTarget = {
  targetIndex: number
  targetDistanceM: number
  projectedTankFraction: number
  targetPoint: [number, number]
}

export function computeRefuelTargets({
  coordinates,
  tankRangeM = 563_270, // ~350 miles
  reserveFraction = 0.25, // alert when 25% remains
  startingFuelFraction = 1.0,
}: {
  coordinates: [number, number][]
  tankRangeM?: number
  reserveFraction?: number
  startingFuelFraction?: number
}): {
  totalDistanceM: number
  targets: RefuelTarget[]
} {
  const range = Math.max(80_000, Math.min(1_600_000, tankRangeM))
  const reserve = Math.max(0.1, Math.min(0.5, reserveFraction))
  const startFuel = Math.max(0.15, Math.min(1.0, startingFuelFraction))

  if (coordinates.length < 2) {
    return { totalDistanceM: 0, targets: [] }
  }

  // Pre-calculate total distance
  let totalDistanceM = 0
  for (let i = 0; i < coordinates.length - 1; i++) {
    totalDistanceM += haversineM(coordinates[i], coordinates[i + 1])
  }

  // If trip is under 30 km or destination is within starting range minus buffer, no stop needed
  const firstDistance =
    startFuel <= reserve
      ? Math.max(5000, range * 0.05)
      : Math.round(range * (startFuel - reserve))

  const destinationBufferM = 16_000 // 16 km (approx 10 miles)
  if (firstDistance >= totalDistanceM - destinationBufferM) {
    return { totalDistanceM: Math.round(totalDistanceM), targets: [] }
  }

  const targetDistances: number[] = [firstDistance]
  const stepM = Math.round(range * (1 - reserve))

  let nextDistance = firstDistance + stepM
  while (nextDistance < totalDistanceM - destinationBufferM && targetDistances.length < 15) {
    targetDistances.push(nextDistance)
    nextDistance += stepM
  }

  const { sampledPoints } = samplePolylineAtDistances(coordinates, targetDistances)

  const targets: RefuelTarget[] = sampledPoints.map((sample, idx) => ({
    targetIndex: idx,
    targetDistanceM: sample.targetDistanceM,
    projectedTankFraction: reserve,
    targetPoint: sample.point,
  }))

  return {
    totalDistanceM: Math.round(totalDistanceM),
    targets,
  }
}
