import type { z } from 'zod'
import { hasGeminiApiKey } from './gemini'
import { searchPlaces } from './geocode'
import { revisePlan } from './planChat'
import { details, zone } from './schema'

type Body = z.infer<typeof details>

// Keep dates, explicit daily waypoints and the destination selected in the form.
// Written preferences can distribute the otherwise unplanned travel days.
export async function planRouteDetails(body: Body, signal?: AbortSignal): Promise<Body> {
  if (!body.routeDetails || !hasGeminiApiKey()) return body
  const destination = body.days.at(-1)!
  const result = await revisePlan(
    `Plan the itinerary using the saved routeDetails as traveler preferences.
Use each day's city and center as its overnight location. Keep the exact day IDs,
dates, origin and destination. Preserve explicit daily waypoints (days whose center
differs from the final destination). Only distribute the remaining days.
Do not claim any lodging is booked. Return a complete plan with no stops.`,
    { body, stops: [] },
    [],
    signal,
  )
  if (!result.snapshot) return body
  const proposed = result.snapshot.body.days
  if (
    proposed.length !== body.days.length ||
    proposed.some((day, i) => day.id !== body.days[i].id || day.date !== body.days[i].date)
  )
    throw new Error('Route planning changed the selected trip dates. Please try again.')
  const days = await Promise.all(
    proposed.map(async (day, i) => {
      const original = body.days[i]
      if (
        i === body.days.length - 1 ||
        original.center.some((coordinate, axis) => coordinate !== destination.center[axis])
      )
        return day.scenery ? { ...original, scenery: day.scenery } : original
      const [place] = await searchPlaces(`${day.city}, ${day.region}`)
      if (!place || !zone.safeParse(place.timeZone).success)
        throw new Error('Could not locate a requested overnight stop. Please try a nearby city.')
      return {
        ...day,
        city: place.name,
        region: place.region || day.region,
        center: [place.longitude, place.latitude] as [number, number],
        timeZone: place.timeZone!,
      }
    }),
  )
  // Recompute driving geometry after the overnight locations change.
  const { route: _route, ...rest } = body
  return details.parse({ ...rest, days })
}
