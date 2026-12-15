import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fuelStopsInput } from '@/lib/wanderwheel/schema'
import { bucketForWeatherCode, fetchDayWeather, isWetBucket } from '@/lib/wanderwheel/weather'
import { EvStopsError, findEvChargersNear, hasNrelApiKey } from '@/lib/wanderwheel/evStops'
import { projectFuelStops } from '@/lib/wanderwheel/fuelStops'
import { runUtilitiesIngestion } from '@/jobs/ingestWanderwheelUtilities'
import { buildDayBriefing } from '@/lib/wanderwheel/briefing'

const originalNrelKey = process.env.NREL_API_KEY
const originalGeminiKey = process.env.GEMINI_API_KEY
const originalOpenMeteoKey = process.env.OPEN_METEO_API_KEY

beforeEach(() => {
  delete process.env.OPEN_METEO_API_KEY
})

afterEach(() => {
  vi.restoreAllMocks()
  if (typeof originalNrelKey === 'undefined') delete process.env.NREL_API_KEY
  else process.env.NREL_API_KEY = originalNrelKey
  if (typeof originalGeminiKey === 'undefined') delete process.env.GEMINI_API_KEY
  else process.env.GEMINI_API_KEY = originalGeminiKey
  if (typeof originalOpenMeteoKey === 'undefined') delete process.env.OPEN_METEO_API_KEY
  else process.env.OPEN_METEO_API_KEY = originalOpenMeteoKey
})

// Minimal payload double: cache lookups always miss, discoveries return the provided docs.
function fakePayload(discoveryDocs: any[] = []) {
  return {
    find: vi.fn(async ({ collection }: any) => {
      if (collection === 'discoveries') return { docs: discoveryDocs }
      return { docs: [] }
    }),
    create: vi.fn(async () => ({})),
    update: vi.fn(async () => ({})),
    logger: { warn: vi.fn(), error: vi.fn() },
  } as any
}

describe('Weather buckets & Open-Meteo client', () => {
  it('maps WMO weather codes to coarse buckets', () => {
    expect(bucketForWeatherCode(0)).toBe('clear')
    expect(bucketForWeatherCode(3)).toBe('cloudy')
    expect(bucketForWeatherCode(45)).toBe('fog')
    expect(bucketForWeatherCode(61)).toBe('rain')
    expect(bucketForWeatherCode(82)).toBe('rain')
    expect(bucketForWeatherCode(75)).toBe('snow')
    expect(bucketForWeatherCode(99)).toBe('storm')
    expect(bucketForWeatherCode(1234)).toBe('cloudy') // unknown codes degrade safely
    expect(isWetBucket('rain')).toBe(true)
    expect(isWetBucket('clear')).toBe(false)
  })

  it('parses a daily forecast and normalizes values', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      Response.json({
        daily: {
          time: ['2026-12-20'],
          weather_code: [61],
          temperature_2m_max: [8.4],
          temperature_2m_min: [2.1],
          precipitation_probability_max: [85],
          wind_speed_10m_max: [22.3],
        },
      }),
    )

    const weather = await fetchDayWeather({
      center: [-75.5, 40.25],
      date: '2026-12-20',
      timeZone: 'America/New_York',
    })

    expect(weather).toMatchObject({
      date: '2026-12-20',
      bucket: 'rain',
      description: 'Rain likely',
      tempMaxC: 8,
      tempMinC: 2,
      precipProbabilityPct: 85,
      windMaxKmh: 22,
    })

    const url = String(fetchMock.mock.calls[0][0])
    expect(url).toContain('api.open-meteo.com/v1/forecast')
    expect(url).toContain('start_date=2026-12-20')
    expect(url).toContain('timezone=America%2FNew_York')
  })

  it('returns null when the forecast service fails', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(new Response('boom', { status: 500 }))
    const weather = await fetchDayWeather({ center: [-75.5, 40.25], date: '2026-12-20' })
    expect(weather).toBeNull()
  })
})

describe('EV charger lookups (NREL AFDC)', () => {
  it('reports capability from the environment', () => {
    delete process.env.NREL_API_KEY
    expect(hasNrelApiKey()).toBe(false)
    process.env.NREL_API_KEY = 'test-nrel-key'
    expect(hasNrelApiKey()).toBe(true)
  })

  it('throws EvStopsError when the API key is missing', async () => {
    delete process.env.NREL_API_KEY
    await expect(
      findEvChargersNear({ center: [-75.9, 40.3] }),
    ).rejects.toThrow(EvStopsError)
  })

  it('queries nearest.json with mapped connectors and normalizes stations', async () => {
    process.env.NREL_API_KEY = 'test-nrel-key'
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      Response.json({
        fuel_stations: [
          {
            id: 123,
            station_name: 'Electrify America Reading',
            address: '1 Main St',
            city: 'Reading',
            state: 'PA',
            zip: '19601',
            latitude: 40.37,
            longitude: -75.94,
            distance: 2.5, // miles from the requested point
            fuel_type: 'ELECTRIC',
            ev_dc_fast_num: 4,
            ev_connectors: [{ type: 'TESLA' }, { type: 'COMBO' }],
          },
        ],
      }),
    )

    const chargers = await findEvChargersNear({
      center: [-75.94, 40.37],
      radiusM: 8000,
      connectorTypes: ['NACS'],
    })

    const url = String(fetchMock.mock.calls[0][0])
    expect(url).toContain('developer.nrel.gov/api/alt-fuel-stations/v1/nearest.json')
    expect(url).toContain('api_key=test-nrel-key')
    expect(url).toContain('EVConnectorList=TESLA') // NACS maps to the NREL TESLA value
    expect(url).toContain('radius=5') // 8 km rounds to 5 miles

    expect(chargers).toHaveLength(1)
    expect(chargers[0]).toMatchObject({
      id: 'nrel-123',
      name: 'Electrify America Reading',
      point: [-75.94, 40.37],
      distanceFromTargetM: Math.round(2.5 * 1609.34),
      connectors: ['NACS', 'CCS'], // TESLA -> NACS, COMBO -> CCS
    })
    expect(chargers[0].address).toContain('Reading')
  })

  it('drops non-electric stations from the response', async () => {
    process.env.NREL_API_KEY = 'test-nrel-key'
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      Response.json({
        fuel_stations: [
          { id: 1, station_name: 'Gas Only', latitude: 40.3, longitude: -75.9, fuel_type: 'GAS' },
          {
            id: 2,
            station_name: 'Charger Hub',
            latitude: 40.31,
            longitude: -75.91,
            fuel_type: 'ELECTRIC',
            ev_level2_evse_num: 2,
          },
        ],
      }),
    )

    const chargers = await findEvChargersNear({ center: [-75.9, 40.3] })
    expect(chargers.map((c) => c.id)).toEqual(['nrel-2'])
  })
})

describe('Fuel stops with energy modes', () => {
  const coords: [number, number][] = [
    [-80, 25],
    [-80, 40],
  ]

  it('defaults to gas mode and keeps the Google Places flow', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      Response.json({
        places: [
          {
            id: 'station-a',
            displayName: { text: 'Pilot' },
            location: { latitude: 30.1, longitude: -80.0 },
            types: ['gas_station'],
          },
        ],
      }),
    )

    const result = await projectFuelStops({ coordinates: coords })
    expect(result.targets.length).toBeGreaterThan(0)
    expect(result.targets[0].stations[0]).toMatchObject({
      placeId: 'station-a',
      source: 'google_places',
    })
    for (const [url] of fetchMock.mock.calls as Array<[any]>) {
      // No NREL calls in gas mode.
      expect(String(url)).not.toContain('developer.nrel.gov')
    }
  })

  it('uses NREL chargers in ev mode', async () => {
    process.env.NREL_API_KEY = 'test-nrel-key'
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      Response.json({
        fuel_stations: [
          {
            id: 9,
            station_name: 'Tesla Supercharger',
            latitude: 30.12,
            longitude: -80.02,
            distance: 1.2,
            fuel_type: 'ELECTRIC',
            ev_dc_fast_num: 8,
            ev_connectors: [{ type: 'TESLA' }],
          },
        ],
      }),
    )

    const result = await projectFuelStops({ coordinates: coords, energyMode: 'ev' })
    expect(result.targets.length).toBeGreaterThan(0)
    const stations = result.targets[0].stations
    expect(stations.length).toBeGreaterThan(0)
    expect(stations[0]).toMatchObject({ placeId: 'nrel-9', source: 'nrel', connectors: ['NACS'] })
  })

  it('merges gas and EV sources in hybrid mode', async () => {
    process.env.NREL_API_KEY = 'test-nrel-key'
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any) => {
      const url = String(input)
      if (url.includes('places.googleapis.com')) {
        return Response.json({
          places: [
            {
              id: 'gas-1',
              displayName: { text: 'Shell' },
              location: { latitude: 30.1, longitude: -80.0 },
              types: ['gas_station'],
            },
          ],
        })
      }
      return Response.json({
        fuel_stations: [
          {
            id: 5,
            station_name: 'EV Hub',
            latitude: 30.11,
            longitude: -80.01,
            distance: 0.5,
            fuel_type: 'ELECTRIC',
            ev_dc_fast_num: 2,
          },
        ],
      })
    })

    const result = await projectFuelStops({
      coordinates: coords,
      energyMode: 'hybrid',
      connectorTypes: ['CCS'],
    })
    const sources = new Set(result.targets[0].stations.map((s) => s.source))
    expect(sources).toEqual(new Set(['google_places', 'nrel']))
  })

  it('accepts energyMode and connectorTypes in the request schema', () => {
    expect(fuelStopsInput.parse({}).energyMode).toBe('gas')
    expect(
      fuelStopsInput.parse({ energyMode: 'hybrid', connectorTypes: ['NACS', 'CCS'] }),
    ).toMatchObject({ energyMode: 'hybrid', connectorTypes: ['NACS', 'CCS'] })
    expect(() => fuelStopsInput.parse({ energyMode: 'solar' })).toThrow()
    expect(() => fuelStopsInput.parse({ connectorTypes: ['PLUG'] })).toThrow()
  })
})

describe('Van-life utilities ingestion (OSM Overpass)', () => {
  it('creates utility discoveries from rest areas, water and dump stations', async () => {
    const payload = fakePayload()
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      Response.json({
        elements: [
          {
            type: 'node',
            id: 111,
            lat: 40.1,
            lon: -75.2,
            tags: { name: 'Ktown Rest Area', highway: 'rest_area', amenity: 'drinking_water' },
          },
          {
            type: 'way',
            id: 222,
            center: { lat: 40.2, lon: -75.3 },
            tags: { amenity: 'sanitary_dump_station' },
          },
          {
            type: 'node',
            id: 333,
            lat: 40.3,
            lon: -75.4,
            tags: { name: 'Random bench', highway: 'bench' }, // not a utility
          },
        ],
      }),
    )

    const result = await runUtilitiesIngestion(payload, { center: [-75.25, 40.15] })

    expect(result.foundCount).toBe(3)
    expect(result.ingestedCount).toBe(2)
    // Only discoveries writes count; the monthly cache marker is a separate create call.
    const discoveryWrites = payload.create.mock.calls
      .map(([arg]: any[]) => arg)
      .filter((arg: any) => arg.collection === 'discoveries')
    expect(discoveryWrites).toHaveLength(2)

    const first = discoveryWrites[0].data
    expect(first).toMatchObject({
      title: 'Ktown Rest Area',
      kind: 'utility',
      point: [-75.2, 40.1],
      utilityTags: ['restArea', 'drinkingWater'],
      externalId: 'osm-node-111',
      attribution: 'OpenStreetMap contributors',
      _status: 'published',
    })

    const second = discoveryWrites[1].data
    expect(second).toMatchObject({
      title: 'Dump station', // unnamed elements fall back to the tag label
      kind: 'utility',
      point: [-75.3, 40.2],
      utilityTags: ['dumpStation'],
      externalId: 'osm-way-222',
    })
  })

  it('skips the Overpass call when the monthly cell cache is warm', async () => {
    const payload = fakePayload()
    payload.find.mockImplementation(async ({ collection }: any) => {
      if (collection === 'wanderwheel-cache') {
        return {
          docs: [
            {
              payload: true,
              expiresAt: new Date(Date.now() + 3600_000).toISOString(),
            },
          ],
        }
      }
      return { docs: [] }
    })
    const fetchMock = vi.spyOn(globalThis, 'fetch')

    const result = await runUtilitiesIngestion(payload, { center: [-75.25, 40.15] })

    expect(result).toEqual({ ingestedCount: 0, foundCount: 0 })
    expect(fetchMock).not.toHaveBeenCalled()
  })
})

describe('Daily briefing', () => {
  const day = {
    id: 'day-1',
    date: '2026-12-20',
    city: 'Reading',
    region: 'Pennsylvania',
    timeZone: 'America/New_York',
    center: [-75.9, 40.35] as [number, number],
  }

  it('builds a deterministic weather-aware briefing without Gemini', async () => {
    delete process.env.GEMINI_API_KEY
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      Response.json({
        daily: {
          time: ['2026-12-20'],
          weather_code: [61],
          temperature_2m_max: [7],
          temperature_2m_min: [1],
          precipitation_probability_max: [90],
          wind_speed_10m_max: [18],
        },
      }),
    )

    const payload = fakePayload([
      { id: 'a1'.repeat(12), title: 'Science Museum', kind: 'stop', point: [-75.89, 40.36], indoor: true },
      { id: 'b2'.repeat(12), title: 'Riverside Trail', kind: 'trail', point: [-75.92, 40.33] },
    ])

    const briefing = await buildDayBriefing({ day, payload })

    expect(briefing.aiGenerated).toBe(false)
    expect(briefing.weather?.bucket).toBe('rain')
    expect(briefing.headline).toContain('Reading')
    expect(briefing.summary.toLowerCase()).toContain('rain')
    // Wet day: the indoor pick must lead the backups.
    expect(briefing.backups[0]).toMatchObject({ name: 'Science Museum', kind: 'stop' })
  })

  it('degrades gracefully when weather and catalog are both unavailable', async () => {
    delete process.env.GEMINI_API_KEY
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(new Response('boom', { status: 502 }))

    const briefing = await buildDayBriefing({ day, payload: fakePayload([]) })

    expect(briefing.weather).toBeNull()
    expect(briefing.backups).toEqual([])
    expect(briefing.headline.length).toBeGreaterThan(0)
    expect(briefing.summary.length).toBeGreaterThan(0)
  })
})