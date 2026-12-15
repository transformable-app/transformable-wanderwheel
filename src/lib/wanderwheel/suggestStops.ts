import type { BasePayload, Where } from 'payload'
import { haversineM } from './fuel'
import { encodePolyline } from './directions'
import {
  hasPlacesApiKey,
  searchPlacesAlongRoute,
  searchPlacesNearby,
  type NormalizedPlace,
} from './places'

export type StopSuggestion = {
  source: 'catalog' | 'google_places'
  discoveryId?: string
  placeId?: string
  name: string
  kind: 'stop' | 'camp' | 'scenic' | 'food' | 'utility'
  point: [number, number]
  summary?: string
  address?: string
  rating?: number
  distanceFromCenterM?: number
}

export type SuggestStopsResult = {
  dayId: string
  center: [number, number]
  suggestions: StopSuggestion[]
}

export async function suggestStops({
  trip,
  dayId,
  kind = 'all',
  query,
  limit = 10,
  payload,
  signal,
}: {
  trip: any
  dayId?: string
  kind?: 'stop' | 'camp' | 'food' | 'scenic' | 'utility' | 'all'
  query?: string
  limit?: number
  payload: BasePayload
  signal?: AbortSignal
}): Promise<SuggestStopsResult> {
  const days = trip?.body?.days || []
  const day =
    (dayId && days.find((d: any) => d.id === dayId)) ||
    days.find((d: any) => d.id === trip?.body?.currentDayId) ||
    days[0]

  if (!day) {
    return { dayId: dayId || '', center: [0, 0], suggestions: [] }
  }

  const center: [number, number] = day.center
  const maxItems = Math.min(20, Math.max(1, limit))
  const suggestions: StopSuggestion[] = []

  // 1. Check published catalog discoveries
  try {
    const catalogWhere: Where = {
      _status: { equals: 'published' },
      point: { near: [...center, 50_000, 0].join(',') },
    }
    if (kind === 'camp') {
      catalogWhere.kind = { equals: 'camp' }
    } else if (kind === 'stop' || kind === 'food') {
      catalogWhere.kind = { equals: 'stop' }
    } else if (kind === 'utility') {
      catalogWhere.kind = { equals: 'utility' }
    } else {
      catalogWhere.kind = { in: ['stop', 'camp'] }
    }

    const discoveries = await payload.find({
      collection: 'discoveries',
      where: catalogWhere,
      limit: maxItems,
      pagination: false,
      overrideAccess: true,
    })

    for (const d of discoveries.docs as any[]) {
      if (Array.isArray(d.point) && d.point.length === 2) {
        const distM = haversineM(center, d.point as [number, number])
        if (distM <= 50_000) {
          // Within 50 km of day center
          suggestions.push({
            source: 'catalog',
            discoveryId: String(d.id),
            name: d.title,
            kind:
              d.kind === 'utility' ? 'utility' : d.kind === 'camp' ? 'camp' : 'stop',
            point: d.point,
            summary: d.summary || undefined,
            distanceFromCenterM: Math.round(distM),
          })
        }
      }
    }
  } catch {
    // Continue if catalog lookup encounters an issue
  }

  // 2. If fewer than limit, supplement with Google Places (utilities come from the OSM catalog only)
  const needed = maxItems - suggestions.length
  if (needed > 0 && kind !== 'utility' && hasPlacesApiKey()) {
    let placeSearchQuery = query?.trim()
    if (!placeSearchQuery) {
      if (kind === 'camp') placeSearchQuery = 'campground RV park'
      else if (kind === 'food') placeSearchQuery = 'local food restaurant diner'
      else if (kind === 'scenic') placeSearchQuery = 'scenic viewpoint overlook park'
      else placeSearchQuery = 'scenic overlook park attraction point of interest'
    }

    let places: NormalizedPlace[] = []
    const routeCoordinates = trip?.body?.route?.coordinates
    if (Array.isArray(routeCoordinates) && routeCoordinates.length >= 2) {
      try {
        // Downsample route coordinates if long
        const step = Math.max(1, Math.floor(routeCoordinates.length / 50))
        const sampled: [number, number][] = []
        for (let i = 0; i < routeCoordinates.length; i += step) {
          sampled.push(routeCoordinates[i])
        }
        if (sampled[sampled.length - 1] !== routeCoordinates[routeCoordinates.length - 1]) {
          sampled.push(routeCoordinates[routeCoordinates.length - 1])
        }

        const encoded = encodePolyline(sampled)
        places = await searchPlacesAlongRoute({
          textQuery: placeSearchQuery,
          encodedPolyline: encoded,
          maxResultCount: needed,
          payload,
          signal,
        })
      } catch {
        places = []
      }
    }

    // Fall back to searchPlacesNearby if along-route search yielded nothing
    if (!places.length) {
      try {
        places = await searchPlacesNearby({
          center,
          radiusM: 25_000,
          includedTypes:
            kind === 'camp'
              ? ['campground', 'rv_park']
              : kind === 'food'
                ? ['restaurant', 'cafe']
                : undefined,
          maxResultCount: needed,
          payload,
          signal,
        })
      } catch {
        places = []
      }
    }

    for (const p of places) {
      const distM = Math.round(haversineM(center, p.point))
      // Avoid duplicate by location or name
      const exists = suggestions.some(
        (s) =>
          s.name.toLowerCase() === p.name.toLowerCase() ||
          haversineM(s.point, p.point) < 200,
      )
      if (!exists) {
        suggestions.push({
          source: 'google_places',
          placeId: p.placeId,
          name: p.name,
          kind: kind === 'camp' ? 'camp' : kind === 'food' ? 'food' : 'stop',
          point: p.point,
          address: p.address,
          rating: p.rating,
          distanceFromCenterM: distM,
        })
      }
    }
  }

  suggestions.sort((a, b) => (a.distanceFromCenterM ?? 0) - (b.distanceFromCenterM ?? 0))

  return {
    dayId: day.id,
    center,
    suggestions: suggestions.slice(0, maxItems),
  }
}
