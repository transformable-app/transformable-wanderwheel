import type { BasePayload } from 'payload'
import type { z } from 'zod'
import { haversineM, samplePolylineAtDistances } from './fuel'
import { hasPlacesApiKey, searchPlacesNearby } from './places'
import type { details } from './schema'

type Body = z.infer<typeof details>
type Day = Body['days'][number]

// A day whose sampled midpoint was snapped to a nearby notable place.
export type RefinedDay = Day & { viaName?: string }

// Days without explicit waypoints repeat the destination. Search along the
// remaining drive without changing the points used to request directions.
export function routeDays({ days, originPoint, route }: Body) {
  const last = days.at(-1)!
  let first = days.length - 1
  while (first > 0 && haversineM(days[first - 1].center, last.center) < 100) first--
  const start = first ? days[first - 1].center : originPoint
  const count = days.length - first
  const road = route?.coordinates
  const matches =
    road && haversineM(road[0], originPoint) < 5000 && haversineM(road.at(-1)!, last.center) < 5000
  let line = matches ? road : [start, last.center]
  if (first && matches) {
    let best = Infinity
    let next = 1
    const scale = Math.cos((start[1] * Math.PI) / 180)
    for (let i = 1; i < line.length; i++) {
      const a = line[i - 1],
        b = line[i]
      const x = (b[0] - a[0]) * scale,
        y = b[1] - a[1]
      const t = Math.max(
        0,
        Math.min(1, ((start[0] - a[0]) * scale * x + (start[1] - a[1]) * y) / (x * x + y * y || 1)),
      )
      const distance = haversineM(start, [a[0] + (b[0] - a[0]) * t, a[1] + y * t])
      if (distance < best) {
        best = distance
        next = i
      }
    }
    line = best < 5000 ? [start, ...line.slice(next)] : [start, last.center]
  }
  const { totalDistanceM } = samplePolylineAtDistances(line, [])
  if (totalDistanceM < 30000) return days
  const targets = Array.from({ length: count }, (_, i) => (totalDistanceM * (i + 0.5)) / count)
  const { sampledPoints } = samplePolylineAtDistances(line, targets)
  return days.map((day, i) =>
    i < first
      ? day
      : {
          ...day,
          center: sampledPoints[i - first].point,
          city: ('Day ' + (i + 1) + ' en route to ' + last.city).slice(0, 100),
        },
  )
}

// Snap sampled day centers to prominent nearby attractions (national parks,
// scenic landmarks) so discovery clusters around places worth visiting rather
// than arbitrary polyline midpoints. Explicitly planned cities are untouched;
// unchanged days keep object identity so callers can still detect moves.
export async function refineDayCenters(
  days: Day[],
  originals: Day[],
  payload: BasePayload,
  signal?: AbortSignal,
): Promise<RefinedDay[]> {
  const refined: RefinedDay[] = []
  for (const [index, day] of days.entries()) {
    if (day === originals[index] || !hasPlacesApiKey()) {
      refined.push(day)
      continue
    }
    try {
      const places = await searchPlacesNearby({
        center: day.center,
        radiusM: 30_000,
        includedTypes: ['national_park', 'park', 'tourist_attraction'],
        maxResultCount: 5,
        fieldTier: 'essentials',
        payload,
        signal,
      })
      const notable = places.filter((p) =>
        p.types?.some((t) => ['park', 'national_park', 'tourist_attraction'].includes(t)),
      )
      const best = [...notable].sort(
        (a, b) =>
          Number(b.types?.includes('national_park') || /national park/i.test(b.name)) -
            Number(a.types?.includes('national_park') || /national park/i.test(a.name)) ||
          Number(!!b.types?.includes('tourist_attraction')) -
            Number(!!a.types?.includes('tourist_attraction')) ||
          haversineM(day.center, a.point) - haversineM(day.center, b.point),
      )[0]
      refined.push(best ? { ...day, center: best.point, viaName: best.name } : day)
    } catch {
      // Snapping is best-effort; keep the sampled midpoint on failure.
      refined.push(day)
    }
  }
  return refined
}
