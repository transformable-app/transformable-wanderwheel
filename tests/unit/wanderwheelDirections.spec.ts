import { createElement } from 'react'
import type { PayloadRequest } from 'payload'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { mobileEndpoints } from '@/endpoints/wanderwheel'
import {
  DirectionsError,
  decodePolyline,
  dedupeConsecutivePoints,
  fetchDirectionsRoute,
} from '@/lib/wanderwheel/directions'
import Journal from '@/components/Journal'

const originalGoogleMapsKey = process.env.GOOGLE_MAPS_API_KEY
const SAMPLE_POLYLINE = '_p~iF~ps|U_ulLnnqC_mqNvxq`@'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.useRealTimers()
  if (typeof originalGoogleMapsKey === 'undefined') {
    delete process.env.GOOGLE_MAPS_API_KEY
  } else {
    process.env.GOOGLE_MAPS_API_KEY = originalGoogleMapsKey
  }
})

describe('Google Directions API helper', () => {
  it('decodes Google encoded polylines into GeoJSON [lng, lat] coordinates', () => {
    expect(decodePolyline(SAMPLE_POLYLINE)).toEqual([
      [-120.2, 38.5],
      [-120.95, 40.7],
      [-126.453, 43.252],
    ])
  })

  it('deduplicates consecutive matching coordinates', () => {
    expect(
      dedupeConsecutivePoints([
        [-75.16, 39.95],
        [-87.63, 41.89],
        [-87.63, 41.89],
        [-122.44, 47.25],
        [-122.44, 47.25],
      ]),
    ).toEqual([
      [-75.16, 39.95],
      [-87.63, 41.89],
      [-122.44, 47.25],
    ])
  })

  it('calls maps.googleapis.com/maps/api/directions/json with lat,lng origin, waypoints, and destination', async () => {
    process.env.GOOGLE_MAPS_API_KEY = 'secret-google-key'
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      Response.json({
        status: 'OK',
        routes: [
          {
            overview_polyline: { points: SAMPLE_POLYLINE },
            legs: [
              { distance: { value: 1200000 }, duration: { value: 42000 } },
              { distance: { value: 3300000 }, duration: { value: 118000 } },
            ],
          },
        ],
      }),
    )

    const result = await fetchDirectionsRoute([
      [-75.16, 39.95],
      [-87.63, 41.89],
      [-87.63, 41.89],
      [-122.44, 47.25],
    ])

    expect(fetchMock).toHaveBeenCalledTimes(1)
    const calledUrl = new URL(String(fetchMock.mock.calls[0][0]))
    expect(calledUrl.hostname).toBe('maps.googleapis.com')
    expect(calledUrl.pathname).toBe('/maps/api/directions/json')
    expect(calledUrl.searchParams.get('origin')).toBe('39.95,-75.16')
    expect(calledUrl.searchParams.get('waypoints')).toBe('41.89,-87.63')
    expect(calledUrl.searchParams.get('destination')).toBe('47.25,-122.44')
    expect(calledUrl.searchParams.get('mode')).toBe('driving')
    expect(calledUrl.searchParams.get('key')).toBe('secret-google-key')

    expect(result).toEqual({
      route: {
        type: 'LineString',
        coordinates: [
          [-120.2, 38.5],
          [-120.95, 40.7],
          [-126.453, 43.252],
        ],
      },
      distanceM: 4500000,
      durationS: 160000,
    })
  })

  it('chunks routes exceeding 27 distinct points and stitches segments seamlessly', async () => {
    process.env.GOOGLE_MAPS_API_KEY = 'secret-google-key'
    const points: [number, number][] = Array.from({ length: 30 }, (_, i) => [-120 + i, 38 + i * 0.1])
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        Response.json({
          status: 'OK',
          routes: [
            {
              overview_polyline: { points: SAMPLE_POLYLINE },
              legs: [{ distance: { value: 1000 }, duration: { value: 60 } }],
            },
          ],
        }),
      )
      .mockResolvedValueOnce(
        Response.json({
          status: 'OK',
          routes: [
            {
              overview_polyline: { points: SAMPLE_POLYLINE },
              legs: [{ distance: { value: 2500 }, duration: { value: 140 } }],
            },
          ],
        }),
      )

    const result = await fetchDirectionsRoute(points)
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(result.distanceM).toBe(3500)
    expect(result.durationS).toBe(200)
    expect(result.route.coordinates.length).toBe(6)
  })

  it('throws clean errors without leaking the API key', async () => {
    delete process.env.GOOGLE_MAPS_API_KEY
    await expect(
      fetchDirectionsRoute([
        [-75.16, 39.95],
        [-87.63, 41.89],
      ]),
    ).rejects.toMatchObject({ status: 503 })

    process.env.GOOGLE_MAPS_API_KEY = 'super-secret-do-not-leak'
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      Response.json({ status: 'ZERO_RESULTS', routes: [] }),
    )
    await expect(
      fetchDirectionsRoute([
        [-75.16, 39.95],
        [-87.63, 41.89],
      ]),
    ).rejects.toMatchObject({ status: 422 })

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      Response.json({
        status: 'REQUEST_DENIED',
        error_message: 'API key super-secret-do-not-leak denied',
      }),
    )
    try {
      await fetchDirectionsRoute([
        [-75.16, 39.95],
        [-87.63, 41.89],
      ])
      expect.unreachable()
    } catch (error) {
      expect(error).toBeInstanceOf(DirectionsError)
      expect((error as DirectionsError).status).toBe(503)
      expect((error as DirectionsError).message).not.toContain('super-secret-do-not-leak')
    }
  })
})

describe('Wanderwheel directions endpoints', () => {
  it('exposes directions capability on /mobile/v1/config and validates /mobile/v1/directions', async () => {
    const configEp = mobileEndpoints.find((e) => e.path === '/mobile/v1/config')
    const directionsEp = mobileEndpoints.find((e) => e.path === '/mobile/v1/directions')
    expect(configEp).toBeDefined()
    expect(directionsEp).toBeDefined()

    delete process.env.GOOGLE_MAPS_API_KEY
    const resNoKey = await configEp!.handler({
      method: 'GET',
      url: 'http://localhost/api/mobile/v1/config',
      headers: new Headers(),
      context: {},
      payload: { db: {}, logger: { error: vi.fn() } },
    } as unknown as PayloadRequest)
    expect(await resNoKey.json()).toMatchObject({ capabilities: { directions: false } })

    process.env.GOOGLE_MAPS_API_KEY = 'test-key'
    const resWithKey = await configEp!.handler({
      method: 'GET',
      url: 'http://localhost/api/mobile/v1/config',
      headers: new Headers(),
      context: {},
      payload: { db: {}, logger: { error: vi.fn() } },
    } as unknown as PayloadRequest)
    expect(await resWithKey.json()).toMatchObject({ capabilities: { directions: true } })

    const makeReq = (body: unknown) =>
      new Request('http://localhost/api/mobile/v1/directions', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      }) as unknown as PayloadRequest & { user?: unknown }

    const unauthReq = Object.assign(makeReq({ points: [[-75, 40], [-87, 41]] }), {
      context: {},
      payload: { db: {}, logger: { error: vi.fn() } },
    }) as unknown as PayloadRequest
    expect((await directionsEp!.handler(unauthReq)).status).toBe(401)

    const user = { id: 'u1', collection: 'users' }
    const badReq = Object.assign(makeReq({ points: [[-75, 40]] }), {
      context: {},
      payload: { db: {}, logger: { error: vi.fn() } },
      user,
    }) as unknown as PayloadRequest
    expect((await directionsEp!.handler(badReq)).status).toBe(422)

    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      Response.json({
        status: 'OK',
        routes: [
          {
            overview_polyline: { points: SAMPLE_POLYLINE },
            legs: [{ distance: { value: 42000 }, duration: { value: 1800 } }],
          },
        ],
      }),
    )

    const okReq = Object.assign(
      makeReq({
        points: [
          [-75.16, 39.95],
          [-87.63, 41.89],
        ],
      }),
      {
        context: {},
        payload: { db: {}, logger: { error: vi.fn() } },
        user,
      },
    ) as unknown as PayloadRequest
    const okRes = await directionsEp!.handler(okReq)
    expect(okRes.status).toBe(200)
    expect(await okRes.json()).toEqual({
      route: {
        type: 'LineString',
        coordinates: [
          [-120.2, 38.5],
          [-120.95, 40.7],
          [-126.453, 43.252],
        ],
      },
      distanceM: 42000,
      durationS: 1800,
    })
  })

  it('auto-populates route on trip create and lazily caches route on GET /trips/:trip/route', async () => {
    process.env.GOOGLE_MAPS_API_KEY = 'test-key'
    const createEp = mobileEndpoints.find(
      (e) => e.path === '/mobile/v1/trips' && e.method === 'post',
    )
    const routeEp = mobileEndpoints.find(
      (e) => e.path === '/mobile/v1/trips/:trip/route' && e.method === 'get',
    )
    expect(createEp).toBeDefined()
    expect(routeEp).toBeDefined()

    vi.spyOn(globalThis, 'fetch').mockImplementation(async () =>
      Response.json({
        status: 'OK',
        routes: [
          {
            overview_polyline: { points: SAMPLE_POLYLINE },
            legs: [{ distance: { value: 1200000 }, duration: { value: 40000 } }],
          },
        ],
      }),
    )

    const tripId = '507f1f77bcf86cd799439011'
    const storedTrips: Record<string, unknown>[] = []
    const updateOne = vi.fn(async () => ({ modifiedCount: 1 }))
    // summary() backfills a slug for records created before slugs existed.
    const findOneAndUpdate = vi.fn(async () => ({ slug: 'phl-to-chicago-' + tripId }))
    const user = { id: '507f1f77bcf86cd799439012', collection: 'users' }

    const createPayloadMock = {
      db: {
        collections: {
          trips: { updateOne, findOneAndUpdate },
        },
      },
      logger: { error: vi.fn() },
      find: vi.fn(async () => ({ docs: [] })),
      create: vi.fn(
        async ({
          collection,
          data,
        }: {
          collection?: string
          data: Record<string, unknown>
        }) => {
          const doc = { id: tripId, ...data }
          if (!collection || collection === 'trips') storedTrips.push(doc)
          return doc
        },
      ),
    }

    const createReq = Object.assign(
      new Request('http://localhost/api/mobile/v1/trips', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          clientId: '216af889-75a7-4106-9414-000000000001',
          title: 'PHL to Chicago',
          origin: 'Philadelphia, PA',
          originPoint: [-75.16, 39.95],
          days: [
            {
              id: 'day-1',
              date: new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10),
              city: 'Chicago',
              region: 'IL',
              timeZone: 'America/Chicago',
              center: [-87.63, 41.89],
            },
          ],
          currentDayId: 'day-1',
          plannedDistanceM: 0,
          traveledDistanceM: 0,
          status: 'planned',
        }),
      }),
      {
        context: {},
        payload: createPayloadMock,
        user,
      },
    ) as unknown as PayloadRequest

    const createdRes = await createEp!.handler(createReq)
    expect(createdRes.status).toBe(201)
    expect(storedTrips[0]).toMatchObject({
      body: {
        plannedDistanceM: 1200000,
        route: {
          type: 'LineString',
          coordinates: [
            [-120.2, 38.5],
            [-120.95, 40.7],
            [-126.453, 43.252],
          ],
        },
      },
    })

    // Lazy backfill on GET /route when existing trip lacks body.route
    const legacyTrip = {
      id: tripId,
      revision: 3,
      creator: user.id,
      members: [],
      body: {
        title: 'Legacy Trip',
        origin: 'Philadelphia, PA',
        originPoint: [-75.16, 39.95],
        days: [
          {
            id: 'day-1',
            date: '2026-06-15',
            city: 'Chicago',
            region: 'IL',
            timeZone: 'America/Chicago',
            center: [-87.63, 41.89],
          },
        ],
        currentDayId: 'day-1',
        plannedDistanceM: 900000,
        traveledDistanceM: 0,
        status: 'active',
      },
    }

    const routeReq = {
      method: 'GET',
      url: `http://localhost/api/mobile/v1/trips/${tripId}/route`,
      headers: new Headers(),
      routeParams: { trip: tripId },
      context: {},
      user,
      payload: {
        db: { collections: { trips: { updateOne, findOneAndUpdate } } },
        logger: { error: vi.fn() },
        find: vi.fn(async () => ({ docs: [legacyTrip] })),
      },
    } as unknown as PayloadRequest

    const routeRes = await routeEp!.handler(routeReq)
    expect(routeRes.status).toBe(200)
    const routeJson = await routeRes.json()
    expect(routeJson.route).toEqual({
      type: 'LineString',
      coordinates: [
        [-120.2, 38.5],
        [-120.95, 40.7],
        [-126.453, 43.252],
      ],
    })
    // The lazy backfill is a compare-and-set guarded by the trip revision.
    expect(updateOne).toHaveBeenCalledWith(
      { _id: tripId, revision: 3, 'body.route': { $exists: false } },
      { $set: { 'body.route': routeJson.route } },
    )
  })
})

describe('Journal New trip Google Directions integration', () => {
  it('estimates road miles and sends route when creating a new trip', async () => {
    vi.useFakeTimers()
    let createdPayload: Record<string, unknown> | undefined
    const route = {
      type: 'LineString',
      coordinates: [
        [-75.16379, 39.95233],
        [-87.65005, 41.85003],
        [-122.44429, 47.25288],
      ],
    }

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = new URL(String(input), 'http://localhost')
      if (url.pathname === '/api/users/me') {
        return Response.json({ user: { id: 'u1', roleNames: ['Customer'] } })
      }
      if (url.pathname === '/api/mobile/v1/directions') {
        return Response.json({ route, distanceM: 4586634, durationS: 155000 })
      }
      if (url.pathname === '/api/mobile/v1/trips' && init?.method === 'POST') {
        createdPayload = JSON.parse(String(init.body))
        return Response.json({ id: 'trip-1', title: createdPayload?.title }, { status: 201 })
      }
      if (url.pathname === '/api/mobile/v1/trips') {
        return Response.json({ docs: [], page: 1, limit: 20, totalDocs: 0, hasNextPage: false })
      }
      if (url.pathname === '/api/mobile/v1/geocode') {
        const q = (url.searchParams.get('query') ?? '').toLowerCase()
        if (q.includes('phil')) {
          return Response.json({
            results: [
              {
                id: 4560349,
                name: 'Philadelphia',
                region: 'Pennsylvania',
                countryCode: 'US',
                latitude: 39.95233,
                longitude: -75.16379,
                timeZone: 'America/New_York',
              },
            ],
          })
        }
        return Response.json({
          results: [
            {
              id: 5812944,
              name: 'Tacoma',
              region: 'Washington',
              countryCode: 'US',
              latitude: 47.25288,
              longitude: -122.44429,
              timeZone: 'America/Los_Angeles',
            },
          ],
        })
      }
      if (url.pathname === '/api/mobile/v1/trips/trip-1') {
        return Response.json({
          id: 'trip-1',
          revision: 1,
          myRole: 'owner',
          title: 'Philadelphia to Tacoma',
          origin: 'Philadelphia, Pennsylvania',
          originPoint: [-75.16379, 39.95233],
          currentDayId: 'day-1',
          plannedDistanceM: 4586634,
          traveledDistanceM: 0,
          status: 'planned',
          dayCount: 2,
          startDate: '2026-07-01',
          endDate: '2026-07-02',
          destination: 'Tacoma, Washington',
          days: [
            {
              id: 'day-1',
              date: '2026-07-01',
              city: 'Tacoma',
              region: 'Washington',
              timeZone: 'America/Los_Angeles',
              center: [-122.44429, 47.25288],
            },
          ],
          members: [{ user: 'u1', role: 'owner' }],
        })
      }
      if (url.pathname === '/api/mobile/v1/trips/trip-1/days/day-1') {
        return Response.json({ timeline: [], nearby: [], nearbyStatus: 'ok' })
      }
      if (url.pathname === '/api/mobile/v1/trips/trip-1/route') {
        return Response.json({ route })
      }
      return Response.json({ docs: [], page: 1, limit: 20, totalDocs: 0, hasNextPage: false })
    })

    render(createElement(Journal))
    await act(async () => {
      await vi.runOnlyPendingTimersAsync()
    })

    fireEvent.change(screen.getByLabelText('From'), { target: { value: 'Philadelphia' } })
    await act(async () => {
      vi.advanceTimersByTime(400)
    })
    fireEvent.click(screen.getByRole('button', { name: /Philadelphia, Pennsylvania/i }))

    fireEvent.change(screen.getByLabelText('Destination'), { target: { value: 'Tacoma' } })
    await act(async () => {
      vi.advanceTimersByTime(400)
    })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Tacoma, Washington/i }))
      await Promise.resolve()
    })

    expect((screen.getByLabelText('Road miles') as HTMLInputElement).value).toBe('2850')
    expect(screen.getByText('Estimated via Google Directions.')).toBeTruthy()

    fireEvent.change(screen.getByLabelText('Start date'), { target: { value: '2026-07-01' } })
    fireEvent.change(screen.getByLabelText('End date'), { target: { value: '2026-07-02' } })

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Create trip' }))
    })

    expect(createdPayload).toMatchObject({
      title: 'Philadelphia to Tacoma',
      plannedDistanceM: Math.round(2850 * 1609.344),
      route,
    })
  })
})
