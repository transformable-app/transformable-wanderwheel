export function buildTripDays(
  destination: { city: string; region: string; point: [number, number] },
  startMs: number,
  length: number,
  timeZone: string,
) {
  return Array.from({ length }, (_, i) => ({
    id: `day-${i + 1}`,
    city: destination.city,
    region: destination.region,
    timeZone,
    center: destination.point,
    date: new Date(startMs + i * 86400000).toISOString().slice(0, 10),
  }))
}

export function plannedDistanceMeters(input: string): number | null {
  // Zero asks the trip endpoint to use the driving route estimate.
  if (!input.trim()) return 0
  const meters = Math.round(Number(input) * 1609.344)
  return Number.isSafeInteger(meters) && meters > 0 ? meters : null
}
