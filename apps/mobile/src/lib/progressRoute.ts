type Coordinate = { latitude: number; longitude: number }

// Interpolate by distance so tightly sampled bends don't dominate the fill.
export function progressRoute(points: Coordinate[], fraction: number) {
  if (points.length < 2 || fraction >= 1) return points
  if (!(fraction > 0)) return points.slice(0, 1)
  const lengths = points.slice(1).map((point, i) => {
    const from = points[i]
    const scale = Math.cos(((point.latitude + from.latitude) * Math.PI) / 360)
    return Math.hypot(point.latitude - from.latitude, (point.longitude - from.longitude) * scale)
  })
  let remaining = lengths.reduce((total, length) => total + length, 0) * fraction
  for (let i = 0; i < lengths.length; i++) {
    const length = lengths[i]
    if (length > 0 && remaining <= length) {
      const from = points[i],
        to = points[i + 1]
      return [
        ...points.slice(0, i + 1),
        {
          latitude: from.latitude + ((to.latitude - from.latitude) * remaining) / length,
          longitude: from.longitude + ((to.longitude - from.longitude) * remaining) / length,
        },
      ]
    }
    remaining -= length
  }
  return points
}
