import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { z } from 'zod'
import {
  PlacesError,
  getPlaceDetails,
  searchPlacesAlongRoute,
  searchPlacesNearby,
} from '@/lib/wanderwheel/places'
import {
  GeminiError,
  generateStructuredJson,
} from '@/lib/wanderwheel/gemini'
import { projectFuelStops } from '@/lib/wanderwheel/fuelStops'
import { fetchDirectionsRoute } from '@/lib/wanderwheel/directions'

const originalGoogleMapsKey = process.env.GOOGLE_MAPS_API_KEY
const originalGeminiKey = process.env.GEMINI_API_KEY

beforeEach(() => {
  process.env.GOOGLE_MAPS_API_KEY = 'test-google-maps-key'
  process.env.GEMINI_API_KEY = 'test-gemini-key'
})

afterEach(() => {
  vi.restoreAllMocks()
  if (typeof originalGoogleMapsKey === 'undefined') {
    delete process.env.GOOGLE_MAPS_API_KEY
  } else {
    process.env.GOOGLE_MAPS_API_KEY = originalGoogleMapsKey
  }
  if (typeof originalGeminiKey === 'undefined') {
    delete process.env.GEMINI_API_KEY
  } else {
    process.env.GEMINI_API_KEY = originalGeminiKey
  }
})

describe('Places API (New) Client', () => {
  it('sends strict Essentials FieldMask for searchPlacesNearby without Enterprise fields', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      Response.json({
        places: [
          {
            id: 'place-gas-1',
            displayName: { text: 'Speedway', languageCode: 'en' },
            formattedAddress: '100 Highway 1, PA',
            location: { latitude: 40.1, longitude: -75.2 },
            types: ['gas_station', 'point_of_interest'],
          },
        ],
      }),
    )

    const places = await searchPlacesNearby({
      center: [-75.2, 40.1],
      radiusM: 5000,
      includedTypes: ['gas_station'],
      fieldTier: 'essentials',
    })

    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [callUrl, callInit] = fetchMock.mock.calls[0]
    expect(callUrl).toBe('https://places.googleapis.com/v1/places:searchNearby')

    const headers = callInit?.headers as Record<string, string>
    expect(headers['X-Goog-Api-Key']).toBe('test-google-maps-key')
    expect(headers['X-Goog-FieldMask']).toBe(
      'places.id,places.displayName,places.location,places.formattedAddress,places.types',
    )
    expect(headers['X-Goog-FieldMask']).not.toContain('reviews')
    expect(headers['X-Goog-FieldMask']).not.toContain('regularOpeningHours')

    expect(places).toEqual([
      {
        placeId: 'place-gas-1',
        name: 'Speedway',
        address: '100 Highway 1, PA',
        point: [-75.2, 40.1],
        types: ['gas_station', 'point_of_interest'],
      },
    ])
  })

  it('sends searchAlongRouteParameters for searchPlacesAlongRoute', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      Response.json({
        places: [
          {
            id: 'place-scenic-1',
            displayName: { text: 'Delaware Water Gap Overlook' },
            location: { latitude: 40.9, longitude: -75.1 },
            types: ['tourist_attraction'],
          },
        ],
      }),
    )

    const places = await searchPlacesAlongRoute({
      textQuery: 'scenic overlook',
      encodedPolyline: '_p~iF~ps|U_ulLnnqC',
      maxResultCount: 5,
    })

    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [callUrl, callInit] = fetchMock.mock.calls[0]
    expect(callUrl).toBe('https://places.googleapis.com/v1/places:searchText')

    const body = JSON.parse(String(callInit?.body))
    expect(body.textQuery).toBe('scenic overlook')
    expect(body.searchAlongRouteParameters?.polyline?.encodedPolyline).toBe('_p~iF~ps|U_ulLnnqC')
    expect(places[0].placeId).toBe('place-scenic-1')
  })

  it('throws PlacesError 503 when API key is missing', async () => {
    delete process.env.GOOGLE_MAPS_API_KEY
    await expect(
      searchPlacesNearby({
        center: [-75, 40],
        radiusM: 5000,
      }),
    ).rejects.toThrow(PlacesError)
  })

  it('fetches place details and parses response', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      Response.json({
        id: 'ChIJ123',
        displayName: { text: 'Historic Diner' },
        formattedAddress: '456 Main St',
        location: { latitude: 41.5, longitude: -80.2 },
        rating: 4.6,
        types: ['restaurant'],
      }),
    )

    const detail = await getPlaceDetails('ChIJ123', 'pro')
    expect(detail).toEqual({
      placeId: 'ChIJ123',
      name: 'Historic Diner',
      address: '456 Main St',
      point: [-80.2, 41.5],
      rating: 4.6,
      types: ['restaurant'],
    })
  })
})

describe('Gemini REST Client', () => {
  it('throws GeminiError 503 when GEMINI_API_KEY is not configured', async () => {
    delete process.env.GEMINI_API_KEY
    await expect(
      generateStructuredJson({
        prompt: 'test prompt',
      }),
    ).rejects.toThrow(GeminiError)
  })

  it('generates structured JSON and extracts fenced markdown blocks', async () => {
    const mockJson = {
      title: 'Midwest Ramble',
      days: 3,
    }

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      Response.json({
        candidates: [
          {
            content: {
              parts: [{ text: '```json\n' + JSON.stringify(mockJson) + '\n```' }],
            },
          },
        ],
      }),
    )

    const schema = z.strictObject({
      title: z.string(),
      days: z.number(),
    })

    const result = await generateStructuredJson({
      prompt: 'Suggest a trip',
      zodSchema: schema,
    })

    expect(result).toEqual(mockJson)
  })

  it('enables googleSearch tool when useSearchGrounding is true', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      Response.json({
        candidates: [
          {
            content: {
              parts: [{ text: JSON.stringify({ events: [] }) }],
            },
          },
        ],
      }),
    )

    await generateStructuredJson({
      prompt: 'Find events',
      useSearchGrounding: true,
    })

    expect(fetchMock).toHaveBeenCalledTimes(1)
    const body = JSON.parse(String(fetchMock.mock.calls[0][1]?.body))
    expect(body.tools).toEqual([{ googleSearch: {} }])
  })
})

describe('Projected Fuel Stops', () => {
  it('projects fuel stops and queries nearby stations along a 1000-mile route', async () => {
    // Mock Places API returning 2 gas stations near target points
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      Response.json({
        places: [
          {
            id: 'station-a',
            displayName: { text: 'Pilot Travel Center' },
            formattedAddress: 'Mile Marker 120, I-80',
            location: { latitude: 30.1, longitude: -80.0 },
            types: ['gas_station'],
          },
          {
            id: 'station-b',
            displayName: { text: 'Love\'s Travel Stop' },
            formattedAddress: 'Exit 122, I-80',
            location: { latitude: 30.15, longitude: -80.05 },
            types: ['gas_station'],
          },
        ],
      }),
    )

    const coords: [number, number][] = [
      [-80, 25],
      [-80, 40],
    ]

    const result = await projectFuelStops({
      coordinates: coords,
      tankRangeM: 563_270, // 350 miles
      reserveFraction: 0.25,
      startingFuelFraction: 1.0,
    })

    expect(result.targets.length).toBeGreaterThanOrEqual(3)
    expect(result.targets[0].stations.length).toBeGreaterThanOrEqual(1)
    expect(result.targets[0].stations[0].placeId).toBe('station-a')
    expect(result.targets[0].stations[0].distanceFromTargetM).toBeTypeOf('number')
  })
})

describe('Route Caching', () => {
  it('uses cached route if available in wanderwheel-cache', async () => {
    const fakeCachedRoute = {
      route: {
        type: 'LineString' as const,
        coordinates: [
          [-75.16, 39.95],
          [-87.63, 41.89],
        ] as [number, number][],
      },
      distanceM: 1200000,
      durationS: 40000,
    }

    const mockPayload: any = {
      find: vi.fn().mockResolvedValueOnce({
        docs: [
          {
            cacheKey: 'route:...',
            payload: fakeCachedRoute,
            expiresAt: new Date(Date.now() + 100000).toISOString(),
          },
        ],
      }),
    }

    const fetchSpy = vi.spyOn(globalThis, 'fetch')

    const result = await fetchDirectionsRoute(
      [
        [-75.16, 39.95],
        [-87.63, 41.89],
      ],
      { payload: mockPayload },
    )

    expect(result).toEqual(fakeCachedRoute)
    expect(fetchSpy).not.toHaveBeenCalled()
  })
})
