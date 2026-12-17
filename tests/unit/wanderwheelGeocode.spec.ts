import { createElement } from 'react'
import type { PayloadRequest } from 'payload'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { mobileEndpoints } from '@/endpoints/wanderwheel'
import { GeocodingError, searchPlaces } from '@/lib/wanderwheel/geocode'
import { PlaceLookup, type PlaceValue } from '@/components/Journal/PlaceLookup'
import Journal from '@/components/Journal'

const originalApiKey = process.env.OPEN_METEO_API_KEY

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.useRealTimers()
  if (typeof originalApiKey === 'undefined') {
    delete process.env.OPEN_METEO_API_KEY
  } else {
    process.env.OPEN_METEO_API_KEY = originalApiKey
  }
})

describe('Open-Meteo geocoding helper', () => {
  it('queries geocoding-api.open-meteo.com and normalizes place matches', async () => {
    delete process.env.OPEN_METEO_API_KEY
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      Response.json({
        results: [
          {
            id: 4887398,
            name: 'Chicago',
            admin1: 'Illinois',
            admin2: 'Cook',
            country_code: 'US',
            country: 'United States',
            latitude: 41.85003,
            longitude: -87.65005,
            timezone: 'America/Chicago',
          },
          {
            id: 1880252,
            name: 'Singapore',
            country_code: 'SG',
            country: 'Singapore',
            latitude: 1.28967,
            longitude: 103.85007,
            timezone: 'Asia/Singapore',
          },
          {
            id: -1,
            name: 'Invalid',
            latitude: 200,
            longitude: 0,
          },
        ],
      }),
    )

    const results = await searchPlaces('  Chicago  ')
    expect(fetchMock).toHaveBeenCalledTimes(1)
    const calledUrl = new URL(String(fetchMock.mock.calls[0][0]))
    expect(calledUrl.hostname).toBe('geocoding-api.open-meteo.com')
    expect(calledUrl.pathname).toBe('/v1/search')
    expect(calledUrl.searchParams.get('name')).toBe('Chicago')
    expect(calledUrl.searchParams.get('apikey')).toBeNull()

    expect(results).toEqual([
      {
        id: 4887398,
        name: 'Chicago',
        region: 'Illinois',
        admin2: 'Cook',
        countryCode: 'US',
        country: 'United States',
        latitude: 41.85003,
        longitude: -87.65005,
        timeZone: 'America/Chicago',
      },
      {
        id: 1880252,
        name: 'Singapore',
        region: 'Singapore',
        countryCode: 'SG',
        country: 'Singapore',
        latitude: 1.28967,
        longitude: 103.85007,
        timeZone: 'Asia/Singapore',
      },
    ])
  })

  it('uses customer-geocoding-api when OPEN_METEO_API_KEY is configured', async () => {
    process.env.OPEN_METEO_API_KEY = 'secret-key'
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(Response.json({ results: [] }))

    await searchPlaces('Tacoma')
    const calledUrl = new URL(String(fetchMock.mock.calls[0][0]))
    expect(calledUrl.hostname).toBe('customer-geocoding-api.open-meteo.com')
    expect(calledUrl.searchParams.get('apikey')).toBe('secret-key')
  })

  it('rejects short queries and maps upstream failures to 503', async () => {
    await expect(searchPlaces('a')).rejects.toMatchObject({ status: 400 })
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('bad gateway', { status: 502 }))
    await expect(searchPlaces('Tacoma')).rejects.toBeInstanceOf(GeocodingError)
    await expect(searchPlaces('Tacoma')).rejects.toMatchObject({ status: 503 })
  })

  it('enforces auth and validation on the /mobile/v1/geocode endpoint', async () => {
    const endpoint = mobileEndpoints.find((e) => e.path === '/mobile/v1/geocode')
    expect(endpoint).toBeDefined()

    const baseReq = (url: string, user?: unknown) =>
      ({
        method: 'GET',
        url,
        headers: new Headers(),
        context: {},
        payload: { db: {}, logger: { error: vi.fn() } },
        user,
      }) as unknown as PayloadRequest

    const unauth = await endpoint!.handler(baseReq('http://localhost/api/mobile/v1/geocode?query=Chicago'))
    expect(unauth.status).toBe(401)

    const user = { id: 'u1', collection: 'users' }
    const badQuery = await endpoint!.handler(
      baseReq('http://localhost/api/mobile/v1/geocode?query=a', user),
    )
    expect(badQuery.status).toBe(422)

    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      Response.json({
        results: [
          {
            id: 4887398,
            name: 'Chicago',
            admin1: 'Illinois',
            country_code: 'US',
            latitude: 41.85003,
            longitude: -87.65005,
            timezone: 'America/Chicago',
          },
        ],
      }),
    )
    const ok = await endpoint!.handler(
      baseReq('http://localhost/api/mobile/v1/geocode?query=Chicago', user),
    )
    expect(ok.status).toBe(200)
    expect(await ok.json()).toEqual({
      results: [
        {
          id: 4887398,
          name: 'Chicago',
          region: 'Illinois',
          countryCode: 'US',
          latitude: 41.85003,
          longitude: -87.65005,
          timeZone: 'America/Chicago',
        },
      ],
    })
  })
})

describe('PlaceLookup and Journal New trip geocoding', () => {
  it('hides manual lat/long by default and allows optional manual fallback', async () => {
    vi.useFakeTimers()
    const search = vi.fn(async () => [
      {
        id: 5812944,
        name: 'Tacoma',
        region: 'Washington',
        admin2: 'Pierce',
        countryCode: 'US',
        latitude: 47.25288,
        longitude: -122.44429,
        timeZone: 'America/Los_Angeles',
      },
    ])
    let latest: PlaceValue = {
      name: '',
      region: '',
      longitude: null,
      latitude: null,
      timeZone: 'UTC',
    }
    const onChange = vi.fn((next: PlaceValue) => {
      latest = next
    })

    const { rerender } = render(
      createElement(PlaceLookup, {
        label: 'Destination',
        value: latest,
        onChange,
        search,
        includeRegion: true,
        includeTimeZone: true,
        defaultTimeZone: 'UTC',
      }),
    )

    expect(screen.queryByLabelText('Longitude')).toBeNull()
    expect(screen.queryByLabelText('Latitude')).toBeNull()

    fireEvent.change(screen.getByLabelText('Destination'), { target: { value: 'Tacoma' } })
    await act(async () => {
      vi.advanceTimersByTime(400)
    })

    expect(search).toHaveBeenCalledWith('Tacoma', expect.any(AbortSignal))
    const option = screen.getByRole('button', { name: /Tacoma, Washington/i })
    fireEvent.click(option)

    expect(latest).toEqual({
      name: 'Tacoma',
      region: 'Washington',
      longitude: -122.44429,
      latitude: 47.25288,
      timeZone: 'America/Los_Angeles',
    })

    rerender(
      createElement(PlaceLookup, {
        label: 'Destination',
        value: latest,
        onChange,
        search,
        includeRegion: true,
        includeTimeZone: true,
        defaultTimeZone: 'UTC',
      }),
    )

    expect(screen.getByText(/47\.2529, -122\.4443 · America\/Los_Angeles/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Enter coordinates manually' }))
    expect(screen.getByLabelText('Longitude')).toBeTruthy()
    expect(screen.getByLabelText('Latitude')).toBeTruthy()
    expect(screen.getByLabelText('Time zone')).toBeTruthy()
  })

  it('creates a trip via geocoded origin, destination, and waypoint lookups', async () => {
    vi.useFakeTimers()
    let createdPayload: Record<string, unknown> | undefined
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = new URL(String(input), 'http://localhost')
      if (url.pathname === '/api/users/me') {
        return Response.json({ user: { id: 'u1', roleNames: ['Customer'] } })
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
        if (q.includes('chic')) {
          return Response.json({
            results: [
              {
                id: 4887398,
                name: 'Chicago',
                region: 'Illinois',
                countryCode: 'US',
                latitude: 41.85003,
                longitude: -87.65005,
                timeZone: 'America/Chicago',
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
      if (url.pathname === '/api/mobile/v1/trips/trip-1/days/day-1') {
        return Response.json({ timeline: [], nearby: [] })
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
          plannedDistanceM: 4506163,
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
              city: 'Chicago',
              region: 'Illinois',
              timeZone: 'America/Chicago',
              center: [-87.65005, 41.85003],
            },
          ],
          members: [{ user: 'u1', role: 'owner' }],
        })
      }
      return Response.json({ docs: [], page: 1, limit: 20, totalDocs: 0, hasNextPage: false })
    })

    render(createElement(Journal))
    await act(async () => {
      await vi.runOnlyPendingTimersAsync()
    })

    expect(screen.getByRole('heading', { name: 'New trip' })).toBeTruthy()
    expect(screen.queryByLabelText('Origin longitude')).toBeNull()
    expect(screen.queryByLabelText('Destination longitude')).toBeNull()

    fireEvent.change(screen.getByLabelText('From'), { target: { value: 'Philadelphia' } })
    await act(async () => {
      vi.advanceTimersByTime(400)
    })
    fireEvent.click(screen.getByRole('button', { name: /Philadelphia, Pennsylvania/i }))

    fireEvent.change(screen.getByLabelText('Destination'), { target: { value: 'Tacoma' } })
    await act(async () => {
      vi.advanceTimersByTime(400)
    })
    fireEvent.click(screen.getByRole('button', { name: /Tacoma, Washington/i }))

    fireEvent.change(screen.getByLabelText('Road miles'), { target: { value: '2800' } })
    fireEvent.change(screen.getByLabelText('Start date'), { target: { value: '2026-07-01' } })
    fireEvent.change(screen.getByLabelText('End date'), { target: { value: '2026-07-02' } })

    fireEvent.click(screen.getByRole('button', { name: 'Add waypoint' }))
    fireEvent.change(screen.getByLabelText('City'), { target: { value: 'Chicago' } })
    await act(async () => {
      vi.advanceTimersByTime(400)
    })
    fireEvent.click(screen.getByRole('button', { name: /Chicago, Illinois/i }))

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Create trip' }))
    })

    expect(createdPayload).toMatchObject({
      title: 'Philadelphia to Tacoma',
      origin: 'Philadelphia, Pennsylvania',
      originPoint: [-75.16379, 39.95233],
      days: [
        {
          id: 'day-1',
          date: '2026-07-01',
          city: 'Chicago',
          region: 'Illinois',
          timeZone: 'America/Chicago',
          center: [-87.65005, 41.85003],
        },
        {
          id: 'day-2',
          date: '2026-07-02',
          city: 'Tacoma',
          region: 'Washington',
          timeZone: 'America/Los_Angeles',
          center: [-122.44429, 47.25288],
        },
      ],
    })
  })

  it('uses geocoded PlaceLookup for Add stop and Log stop and sends coordinates when selected', async () => {
    vi.useFakeTimers()
    const stopPayloads: Record<string, unknown>[] = []
    const tripSummary = {
      id: 'trip-1',
      revision: 1,
      myRole: 'owner',
      title: 'Cleveland to Chicago',
      origin: 'Cleveland, OH',
      originPoint: [-81.69, 41.5],
      currentDayId: 'day-1',
      plannedDistanceM: 550000,
      traveledDistanceM: 0,
      status: 'active',
      dayCount: 1,
      startDate: '2026-07-01',
      endDate: '2026-07-01',
      destination: 'Chicago, Illinois',
      days: [
        {
          id: 'day-1',
          date: '2026-07-01',
          city: 'Chicago',
          region: 'Illinois',
          timeZone: 'America/Chicago',
          center: [-87.65005, 41.85003],
        },
      ],
      members: [{ user: 'u1', role: 'owner' }],
    }

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = new URL(String(input), 'http://localhost')
      if (url.pathname === '/api/users/me') {
        return Response.json({ user: { id: 'u1', roleNames: ['Customer'] } })
      }
      if (url.pathname === '/api/mobile/v1/trips') {
        return Response.json({ docs: [tripSummary], page: 1, limit: 20, totalDocs: 1, hasNextPage: false })
      }
      if (url.pathname === '/api/mobile/v1/trips/trip-1') {
        return Response.json(tripSummary)
      }
      if (url.pathname === '/api/mobile/v1/trips/trip-1/days/day-1') {
        return Response.json({ timeline: [], nearby: [] })
      }
      if (url.pathname === '/api/mobile/v1/trips/trip-1/stops' && init?.method === 'POST') {
        const body = JSON.parse(String(init.body)) as Record<string, unknown>
        stopPayloads.push(body)
        return Response.json({ id: 'stop-' + stopPayloads.length, ...body }, { status: 201 })
      }
      if (url.pathname === '/api/mobile/v1/geocode') {
        return Response.json({
          results: [
            {
              id: 4887398,
              name: 'Chicago',
              region: 'Illinois',
              countryCode: 'US',
              latitude: 41.85003,
              longitude: -87.65005,
              timeZone: 'America/Chicago',
            },
          ],
        })
      }
      return Response.json({ docs: [], page: 1, limit: 20, totalDocs: 0, hasNextPage: false })
    })

    render(createElement(Journal))
    await act(async () => {
      await vi.runOnlyPendingTimersAsync()
    })

    // Add stop with geocoded selection
    fireEvent.click(screen.getByRole('button', { name: 'Add stop' }))
    expect(screen.getByRole('button', { name: 'Enter coordinates manually' })).toBeTruthy()
    fireEvent.change(screen.getByLabelText('Place'), { target: { value: 'Chicago' } })
    await act(async () => {
      vi.advanceTimersByTime(400)
    })
    fireEvent.click(screen.getByRole('button', { name: /Chicago, Illinois/i }))

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    })

    expect(stopPayloads[0]).toMatchObject({
      name: 'Chicago, Illinois',
      dayId: 'day-1',
      point: [-87.65005, 41.85003],
    })

    // Log stop with plain place text fallback (no geocode selection)
    fireEvent.click(screen.getByRole('button', { name: 'Log stop' }))
    fireEvent.change(screen.getByLabelText('Place'), { target: { value: 'Corner Diner' } })

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    })

    expect(stopPayloads[1]).toMatchObject({
      name: 'Corner Diner',
      dayId: 'day-1',
    })
    expect(stopPayloads[1].point).toBeUndefined()
  })
})
