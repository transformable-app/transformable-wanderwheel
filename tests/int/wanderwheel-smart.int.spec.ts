// @vitest-environment node
import type { MongooseAdapter } from '@payloadcms/db-mongodb'
import { randomUUID } from 'node:crypto'
import { getPayload, handleEndpoints } from 'payload'
import { afterEach, describe, expect, it, vi } from 'vitest'
import config from '@/payload.config'
import { supplementPlaces } from '@/jobs/wanderwheelPlaceFallback'
import { enrichTrip } from '@/jobs/enrichWanderwheelTrip'
import { runEventsIngestion } from '@/jobs/ingestWanderwheelEvents'
import { runTrailsIngestion } from '@/jobs/ingestWanderwheelTrails'
import { runUtilitiesIngestion } from '@/jobs/ingestWanderwheelUtilities'
import { runLodgingIngestion } from '@/jobs/ingestWanderwheelLodging'

const usesTestDatabase = /^mongodb:\/\/127\.0\.0\.1:\d+\/ww_test_\w+$/.test(
  process.env.DATABASE_URL ?? '',
)

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllEnvs()
})

describe.skipIf(!usesTestDatabase)('Wanderwheel Phase 1 & 2 integration', () => {
  it('enforces auth, geospatial catalog filtering, day validation, caching, and jobs against MongoDB', async () => {
    vi.stubEnv('GOOGLE_MAPS_API_KEY', 'test-gmaps-key')
    vi.stubEnv('GEMINI_API_KEY', 'test-gemini-key')
    vi.stubEnv('NREL_API_KEY', 'test-nrel-key')

    const payload = await getPayload({ config })
    const db = (payload.db as MongooseAdapter).connection.db!

    // Ensure TTL index on wanderwheel-cache was created at startup
    const cacheIndexes = await db.collection('wanderwheel-caches').indexes()
    expect(cacheIndexes.some((idx) => idx.key.expiresAt === 1 && idx.expireAfterSeconds === 0)).toBe(true)

    const password = randomUUID()
    const email = () => randomUUID() + '@example.com'

    const adminRole =
      (await payload.find({ collection: 'roles', where: { name: { equals: 'Admin' } } })).docs[0] ??
      (await payload.create({ collection: 'roles', data: { name: 'Admin' } }))
    const customerRole =
      (await payload.find({ collection: 'roles', where: { name: { equals: 'Customer' } } })).docs[0] ??
      (await payload.create({ collection: 'roles', data: { name: 'Customer' } }))

    const adminUser = await payload.create({
      collection: 'users',
      data: { email: email(), password, roles: [adminRole.id] },
    })
    const adminToken = (await payload.login({ collection: 'users', data: { email: adminUser.email, password } })).token!

    async function customerAccount() {
      const user = await payload.create({
        collection: 'users',
        data: { email: email(), password, roles: [customerRole.id] },
      })
      const { token } = await payload.login({
        collection: 'users',
        data: { email: user.email, password },
      })
      return { user, token: token! }
    }

    const owner = await customerAccount()
    const viewer = await customerAccount()
    const outsider = await customerAccount()

    const call = async (
      path: string,
      method = 'GET',
      body?: unknown,
      token: string | null = owner.token,
      expectedStatus = 200,
      revision?: number,
    ) => {
      const headers: Record<string, string> = { 'content-type': 'application/json' }
      if (token) headers.authorization = 'JWT ' + token
      if (revision !== undefined) headers['If-Match'] = `"${revision}"`
      const response = await handleEndpoints({
        config,
        request: new Request('http://localhost:3000/api/' + path, {
          method,
          headers,
          body: body === undefined ? undefined : JSON.stringify(body),
        }),
      })
      expect(response.status, `${method} ${path}`).toBe(expectedStatus)
      return response.status === 204 ? null : response.json()
    }

    // 1. Config reports enabled capabilities
    const cfg = await call('mobile/v1/config', 'GET', undefined, null, 200)
    expect(cfg.capabilities).toMatchObject({
      trips: true,
      rides: true,
      directions: true,
      places: true,
      fuelStops: true,
      evChargers: true,
      aiSuggestions: true,
    })

    // 2. Seed unrelated Miami discoveries (> 15) BEFORE Chicago discoveries to test geospatial $near filtering
    for (let i = 0; i < 15; i++) {
      await payload.create({
        collection: 'discoveries',
        data: {
          title: `Miami Stop ${i}`,
          kind: 'stop',
          point: [-80.19, 25.76],
          timeZone: 'America/New_York',
          _status: 'published',
        },
      })
    }
    const chicagoMuseum = await payload.create({
      collection: 'discoveries',
      data: {
        title: 'Art Institute Rain Backup',
        kind: 'stop',
        indoor: true,
        point: [-87.6237, 41.8796],
        timeZone: 'America/Chicago',
        _status: 'published',
      },
    })
    const chicagoWater = await payload.create({
      collection: 'discoveries',
      data: {
        title: 'Grant Park Fountain Water',
        kind: 'utility',
        utilityTags: ['drinkingWater'],
        point: [-87.619, 41.8758],
        timeZone: 'America/Chicago',
        _status: 'published',
      },
    })
    await payload.create({
      collection: 'discoveries',
      data: {
        title: 'Lakefront Trail',
        kind: 'trail',
        difficulty: 'easy',
        distanceM: 12000,
        surface: 'paved',
        trailTags: ['scenic', 'riverfront'],
        point: [-87.615, 41.88],
        timeZone: 'America/Chicago',
        _status: 'published',
      },
    })

    // 3. Create a trip (mocking Google Directions once) and share read-only with viewer
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url
      if (url.includes('maps.googleapis.com/maps/api/directions/json')) {
        return Response.json({
          status: 'OK',
          routes: [
            {
              overview_polyline: { points: '_p~iF~ps|U_ulLnnqC_mqNvxq`@' },
              legs: [{ distance: { value: 1_200_000 }, duration: { value: 45_000 } }],
            },
          ],
        })
      }
      if (url.includes('places.googleapis.com/v1/places:searchNearby')) {
        return Response.json({
          places: [
            {
              id: 'gas-1',
              displayName: { text: 'Route Gas' },
              formattedAddress: '100 I-80',
              location: { latitude: 40.5, longitude: -120.8 },
              types: ['gas_station'],
            },
          ],
        })
      }
      if (url.includes('developer.nrel.gov/api/alt-fuel-stations/v1/nearest.json')) {
        return Response.json({
          fuel_stations: [
            {
              id: 9001,
              station_name: 'Route Supercharger',
              street_address: '200 I-80',
              latitude: 40.52,
              longitude: -120.82,
              distance: 1.5,
              fuel_type: 'ELECTRIC',
              ev_connector_types: ['TESLA'],
              ev_connectors: ['TESLA'],
            },
          ],
        })
      }
      if (url.includes('api.open-meteo.com/v1/forecast')) {
        return Response.json({
          daily: {
            time: ['2026-07-10'],
            weather_code: [61],
            temperature_2m_max: [24],
            temperature_2m_min: [17],
            precipitation_probability_max: [80],
            wind_speed_10m_max: [18],
          },
        })
      }
      if (url.includes('generativelanguage.googleapis.com')) {
        return Response.json({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      headline: 'Rainy Chicago day: head indoors',
                      summary: 'Expect rain in Chicago today. Keep the Art Institute in reserve.',
                      backups: [
                        { id: String(chicagoMuseum.id), reason: 'Great indoor backup on a wet day.' },
                        { id: '000000000000000000000000', reason: 'Hallucinated id should drop.' },
                      ],
                    }),
                  },
                ],
              },
            },
          ],
        })
      }
      throw new Error(`Unexpected unmocked fetch URL: ${url}`)
    })

    const createdTrip = await call(
      'mobile/v1/trips',
      'POST',
      {
        clientId: randomUUID(),
        title: 'Chicago Loop',
        origin: 'Oak Park, IL',
        originPoint: [-87.7845, 41.885],
        days: [
          {
            id: 'day-1',
            date: '2026-07-10',
            city: 'Chicago',
            region: 'Illinois',
            timeZone: 'America/Chicago',
            center: [-87.6298, 41.8781],
          },
        ],
        currentDayId: 'day-1',
        plannedDistanceM: 0,
        traveledDistanceM: 0,
        status: 'planned',
        route: {
          type: 'LineString',
          coordinates: [
            [-120.2, 38.5],
            [-126.453, 43.252],
          ],
        },
      },
      owner.token,
      201,
    )

    // Give fire-and-forget enrichment queueing a tick and verify job was queued
    await new Promise((r) => setTimeout(r, 150))
    const queuedJobs = await payload.find({
      collection: 'payload-jobs',
      where: { taskSlug: { equals: 'enrichWanderwheelTrip' } },
      overrideAccess: true,
    })
    expect(queuedJobs.docs.length).toBeGreaterThanOrEqual(1)

    await call(
      `mobile/v1/trips/${createdTrip.id}/members`,
      'PUT',
      [{ user: viewer.user.id, role: 'viewer' }],
      owner.token,
      200,
      createdTrip.revision,
    )

    // 4. Auth checks on all new endpoints
    await call('mobile/v1/routes/suggest', 'POST', { startDate: '2026-07-10', dayCount: 2 }, null, 401)
    await call('mobile/v1/places/ChIJ123', 'GET', undefined, null, 401)
    await call(`mobile/v1/trips/${createdTrip.id}/suggest-stops`, 'GET', undefined, null, 401)
    await call(`mobile/v1/trips/${createdTrip.id}/suggest-stops`, 'GET', undefined, outsider.token, 404)
    await call(`mobile/v1/trips/${createdTrip.id}/days/day-1/suggest-trails`, 'POST', {}, outsider.token, 404)
    await call(`mobile/v1/trips/${createdTrip.id}/fuel-stops`, 'POST', {}, outsider.token, 404)
    await call(`mobile/v1/trips/${createdTrip.id}/days/day-1/briefing`, 'GET', undefined, outsider.token, 404)
    await call('mobile/v1/admin/ingest-events', 'POST', {}, owner.token, 403)

    // 5. Invalid day handling
    await call(`mobile/v1/trips/${createdTrip.id}/suggest-stops?dayId=missing-day`, 'GET', undefined, owner.token, 422)
    await call(`mobile/v1/trips/${createdTrip.id}/days/missing-day/suggest-trails`, 'POST', {}, owner.token, 422)
    await call(`mobile/v1/trips/${createdTrip.id}/days/missing-day/briefing`, 'GET', undefined, owner.token, 422)

    // 6. Geospatial catalog results in suggest-stops & suggest-trails despite 15 earlier Miami rows
    const stopsRes = await call(
      `mobile/v1/trips/${createdTrip.id}/suggest-stops?dayId=day-1&kind=stop&limit=5`,
      'GET',
      undefined,
      viewer.token,
      200,
    )
    expect(stopsRes.suggestions.some((s: any) => s.discoveryId === chicagoMuseum.id)).toBe(true)

    // kind=food must not leak utility rows as food stops
    const foodRes = await call(
      `mobile/v1/trips/${createdTrip.id}/suggest-stops?dayId=day-1&kind=food&limit=5`,
      'GET',
      undefined,
      viewer.token,
      200,
    )
    expect(foodRes.suggestions.some((s: any) => s.discoveryId === chicagoWater.id)).toBe(false)

    // kind=utility surfaces OSM water utility
    const utilRes = await call(
      `mobile/v1/trips/${createdTrip.id}/suggest-stops?dayId=day-1&kind=utility&limit=5`,
      'GET',
      undefined,
      viewer.token,
      200,
    )
    expect(utilRes.suggestions.map((s: any) => s.discoveryId)).toContain(chicagoWater.id)

    const trailsRes = await call(
      `mobile/v1/trips/${createdTrip.id}/days/day-1/suggest-trails`,
      'POST',
      { difficulty: 'easy', surfaces: ['paved'] },
      viewer.token,
      200,
    )
    expect(trailsRes.trails).toHaveLength(1)
    expect(trailsRes.trails[0].name).toBe('Lakefront Trail')

    // 7. Hybrid fuel stops (gas + EV) & cache reuse
    const fuelRes = await call(
      `mobile/v1/trips/${createdTrip.id}/fuel-stops`,
      'POST',
      { energyMode: 'hybrid', connectorTypes: ['NACS'], tankRangeM: 400_000, reserveFraction: 0.25 },
      viewer.token,
      200,
    )
    expect(fuelRes.targets.length).toBeGreaterThanOrEqual(1)
    const sources = fuelRes.targets[0].stations.map((s: any) => s.source)
    expect(sources).toContain('google_places')
    expect(sources).toContain('nrel')

    // 8. Briefing (wet weather + indoor backup + drops hallucinated ID + caches AI copy)
    const briefing1 = await call(
      `mobile/v1/trips/${createdTrip.id}/days/day-1/briefing`,
      'GET',
      undefined,
      viewer.token,
      200,
    )
    expect(briefing1.aiGenerated).toBe(true)
    expect(briefing1.weather.bucket).toBe('rain')
    expect(briefing1.backups).toHaveLength(1)
    expect(briefing1.backups[0].discoveryId).toBe(chicagoMuseum.id)

    const callsBeforeSecondBriefing = fetchSpy.mock.calls.length
    const briefing2 = await call(
      `mobile/v1/trips/${createdTrip.id}/days/day-1/briefing`,
      'GET',
      undefined,
      owner.token,
      200,
    )
    expect(briefing2.headline).toBe(briefing1.headline)
    // Both Open-Meteo weather and Gemini briefing hit wanderwheel-cache on second request!
    expect(fetchSpy.mock.calls.length).toBe(callsBeforeSecondBriefing)

    // 9. Background ingestion idempotency against real MongoDB
    vi.restoreAllMocks()
    vi.stubEnv('GEMINI_API_KEY', 'test-gemini-key')
    let routeEvent = false
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url
      if (url.includes('geocoding-api.open-meteo.com')) {
        return Response.json({
          results: [
            {
              id: 4887398,
              name: 'Chicago',
              admin1: 'Illinois',
              country: 'United States',
              country_code: 'US',
              latitude: 41.85,
              longitude: -87.65,
              timezone: 'America/Chicago',
            },
          ],
        })
      }
      if (url.includes('generativelanguage.googleapis.com')) {
        return Response.json({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      events: routeEvent ? [
                        {title:'Invalid result'},
                        ...['16','17'].map(date=>({
                          title:'Park concert '+date, latitude:41.85, longitude:-87.65,
                          startsAt:`2099-06-${date}T22:00:00-05:00`, endsAt:`2099-06-${date}T23:00:00-05:00`,
                          sourceUrl:'https://example.org/show/'+date, attribution:'City',
                        })),
                      ] : [
                        {
                          title: 'Millennium Park Summer Concert',
                          summary: 'Free outdoor concert',
                          startsAt: '2026-07-10T18:00:00Z',
                          endsAt: '2026-07-10T21:00:00Z',
                          sourceUrl: 'https://example.org/concert',
                          attribution: 'City Cultural Dept',
                        },
                      ],
                    }),
                  },
                ],
              },
            },
          ],
        })
      }
      if (url.includes('overpass-api.de')) {
        const query = decodeURIComponent(url)
        if (query.includes('camp_site')) {
          return Response.json({
            elements: [
              {
                type: 'node',
                id: 999001,
                lat: 41.87,
                lon: -87.63,
                tags: { tourism: 'camp_site', name: 'Riverbend Campground' },
              },
            ],
          })
        }
        if (query.includes('out geom')) {
          // Stage-2 member geometry for the far long-distance relation.
          return Response.json({
            elements: [
              {
                type: 'way',
                id: 555001,
                geometry: [
                  { lat: 42.05, lon: -87.95 },
                  { lat: 42.1, lon: -87.9 },
                ],
              },
            ],
          })
        }
        return Response.json({
          elements: [
            {
              type: 'relation',
              id: 777001,
              tags: { name: 'Des Plaines River Trail', route: 'bicycle', surface: 'gravel' },
              bounds: { minlat: 41.9, minlon: -87.86, maxlat: 42.05, maxlon: -87.84 },
            },
            {
              type: 'relation',
              id: 777002,
              tags: { name: 'Long Ridge Rail Trail', route: 'hiking' },
              bounds: { minlat: 42.3, minlon: -88.2, maxlat: 42.5, maxlon: -88.0 },
            },
            {
              type: 'node',
              id: 888003, lat: 41.88, lon: -87.64, tags: { tourism: 'viewpoint', name: 'Lake View' },
            },
            {
              type: 'node',
              id: 888002, lat: 41.88, lon: -87.64, tags: { amenity: 'fuel', name: 'Test Gas' },
            },
            {
              type: 'node', id: 888001,
              lat: 41.88,
              lon: -87.64,
              tags: { highway: 'rest_area', name: 'I-90 Rest Stop' },
            },
          ],
        })
      }
      throw new Error(`Unexpected URL: ${url}`)
    })

    const ev1 = await call('mobile/v1/admin/ingest-events', 'POST', { city: 'Chicago', region: 'Illinois' }, adminToken, 200)
    expect(ev1.ingestedCount).toBe(1)
    const ev2 = await runEventsIngestion(payload, { city: 'Chicago', region: 'Illinois' })
    expect(ev2.ingestedCount).toBe(0)
    routeEvent = true
    const byDay = await runEventsIngestion(payload, {}, {
      id:'second', city:'Chicago', region:'IL', date:'2099-06-16', timeZone:'America/Chicago', center:[-87.65,41.85],
    })
    expect(byDay.ingestedCount).toBe(1)
    routeEvent = false

    const tr1 = await runTrailsIngestion(payload, { center: [-87.85, 41.95], timeZone: 'America/Chicago' })
    // Both relations ingest; the far one needs a stage-2 geometry lookup.
    expect(tr1.ingestedCount).toBe(2)
    const tr2 = await runTrailsIngestion(payload, { center: [-87.85, 41.95], timeZone: 'America/Chicago' })
    expect(tr2.ingestedCount).toBe(0)
    const trailPointOf = async (externalId: string) =>
      ((
        await payload.find({
          collection: 'discoveries',
          where: { externalId: { equals: externalId } },
          limit: 1,
          pagination: false,
          overrideAccess: true,
        })
      ).docs[0] as any)?.point
    // A local trail keeps its bbox center…
    expect(await trailPointOf('osm-rel-777001')).toEqual([-87.85, 41.975])
    // …while a long-distance route stores the nearest geometry vertex, not the
    // far-away bbox center [-88.1, 42.4], so itinerary matching can find it.
    expect(await trailPointOf('osm-rel-777002')).toEqual([-87.95, 42.05])

    const ut1 = await runUtilitiesIngestion(payload, { center: [-87.64, 41.88], timeZone: 'America/Chicago' })
    expect(ut1.ingestedCount).toBe(3)
    const scenic = await payload.find({
      collection: 'discoveries',
      where: { externalId: { equals: 'osm-node-888003' } },
    })
    expect(scenic.docs[0]).toMatchObject({ kind: 'stop', title: 'Lake View', _status: 'published' })
    const ut2 = await runUtilitiesIngestion(payload, { center: [-87.64, 41.88], timeZone: 'America/Chicago' })
    expect(ut2.ingestedCount).toBe(0)

    // Lodging ingestion surfaces campsites as published camp discoveries and
    // dedupes the OSM pass per grid cell for a month.
    const lg1 = await runLodgingIngestion(payload, { center: [-87.64, 41.88], timeZone: 'America/Chicago' })
    expect(lg1.ingestedCount).toBe(1)
    const campDoc = (
      await payload.find({
        collection: 'discoveries',
        where: { externalId: { equals: 'osm-node-999001' } },
        limit: 1,
        pagination: false,
        overrideAccess: true,
      })
    ).docs[0] as any
    expect(campDoc.kind).toBe('camp')
    const lg2 = await runLodgingIngestion(payload, { center: [-87.64, 41.88], timeZone: 'America/Chicago' })
    expect(lg2.ingestedCount).toBe(0)

    // 10. Verify enrichTrip task runner executes end-to-end without error
    const enrichOut = await enrichTrip(payload, createdTrip.id)
    expect(enrichOut).toMatchObject({
      routeWarmed: false, // trip already had a route
      trailsIngested: 0,
      utilitiesIngested: 0,
      eventsIngested: 0,
    })

    // 11. nearby?kind=utility surfaces OSM utilities
    const nearbyUtility = await call(
      'mobile/v1/nearby?lng=-87.64&lat=41.88&date=2026-07-10&timeZone=America/Chicago&kind=utility',
      'GET',
      undefined,
      viewer.token,
      200,
    )
    expect(nearbyUtility.docs.some((d: any) => d.kind === 'utility')).toBe(true)

    // 12. routes/suggest & places/:placeId endpoints + caching
    vi.restoreAllMocks()
    vi.stubEnv('GOOGLE_MAPS_API_KEY', 'test-gmaps-key')
    vi.stubEnv('GEMINI_API_KEY', 'test-gemini-key')
    const smartFetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url
      if (url.includes('geocoding-api.open-meteo.com')) {
        return Response.json({
          results: [
            {
              id: 4887398,
              name: 'Madison',
              admin1: 'Wisconsin',
              country: 'United States',
              country_code: 'US',
              latitude: 43.0731,
              longitude: -89.4012,
              timezone: 'America/Chicago',
            },
          ],
        })
      }
      if (url.includes('generativelanguage.googleapis.com')) {
        return Response.json({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      title: 'Chicago to Madison Weekend',
                      rationale: 'Scenic lake-to-capitol run.',
                      days: [
                        {
                          city: 'Madison',
                          region: 'Wisconsin',
                          title: 'Capitol & Lakes',
                          sceneKey: 'city',
                        },
                      ],
                    }),
                  },
                ],
              },
            },
          ],
        })
      }
      if (url.includes('maps.googleapis.com/maps/api/directions/json')) {
        return Response.json({
          status: 'OK',
          routes: [
            {
              overview_polyline: { points: '_p~iF~ps|U_ulLnnqC' },
              legs: [{ distance: { value: 235_000 }, duration: { value: 9_000 } }],
            },
          ],
        })
      }
      if (url.includes('places.googleapis.com/v1/places/ChIJ-demo-1')) {
        return Response.json({
          id: 'ChIJ-demo-1',
          displayName: { text: 'Capitol Coffee' },
          formattedAddress: '10 Pinckney St, Madison, WI',
          location: { latitude: 43.074, longitude: -89.384 },
          rating: 4.8,
          types: ['cafe'],
        })
      }
      throw new Error(`Unexpected fetch URL: ${url}`)
    })

    const suggestedRoute = await call(
      'mobile/v1/routes/suggest',
      'POST',
      {
        originPoint: [-87.6298, 41.8781],
        destinationQuery: 'Madison, Wisconsin',
        startDate: '2026-07-10',
        dayCount: 1,
        pace: 'balanced',
      },
      owner.token,
      200,
    )
    expect(suggestedRoute.days).toHaveLength(1)
    expect(suggestedRoute.plannedDistanceM).toBe(235_000)

    const callsAfterSuggest = smartFetchSpy.mock.calls.length
    const suggestedRouteCached = await call(
      'mobile/v1/routes/suggest',
      'POST',
      {
        originPoint: [-87.6298, 41.8781],
        destinationQuery: 'Madison, Wisconsin',
        startDate: '2026-07-10',
        dayCount: 1,
        pace: 'balanced',
      },
      owner.token,
      200,
    )
    expect(suggestedRouteCached.title).toBe(suggestedRoute.title)
    // Geocoder was called only for destinationQuery before cache check; Gemini & Directions were NOT re-called
    expect(smartFetchSpy.mock.calls.slice(callsAfterSuggest).some((c) => String(c[0]).includes('generativelanguage'))).toBe(false)
    expect(smartFetchSpy.mock.calls.slice(callsAfterSuggest).some((c) => String(c[0]).includes('directions'))).toBe(false)

    const placeDetail1 = await call('mobile/v1/places/ChIJ-demo-1', 'GET', undefined, owner.token, 200)
    expect(placeDetail1.name).toBe('Capitol Coffee')
    const callsAfterDetail1 = smartFetchSpy.mock.calls.length
    const placeDetail2 = await call('mobile/v1/places/ChIJ-demo-1', 'GET', undefined, viewer.token, 200)
    expect(placeDetail2.name).toBe('Capitol Coffee')
    expect(smartFetchSpy.mock.calls.length).toBe(callsAfterDetail1)

    // 13. Strict trail filters exclude trails missing requested surface or distanceM
    await payload.create({
      collection: 'discoveries',
      data: {
        title: 'Undocumented Surface Trail',
        kind: 'trail',
        difficulty: 'easy',
        distanceM: 5000,
        point: [-87.62, 41.88],
        timeZone: 'America/Chicago',
        _status: 'published',
      },
    })
    const strictTrails = await call(
      `mobile/v1/trips/${createdTrip.id}/days/day-1/suggest-trails`,
      'POST',
      { difficulty: 'easy', surfaces: ['paved'], minDistanceM: 10_000 },
      viewer.token,
      200,
    )
    expect(strictTrails.trails.map((t: any) => t.name)).toEqual(['Lakefront Trail'])

    // A failed map provider must not leave the catalog empty.
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
      const types = JSON.parse(String(init?.body)).includedTypes
      const name = types?.[0] ?? 'Prairie Bike Trail'
      const place = (text: string) => ({
        id: text, displayName: { text }, location: { latitude: 45.55, longitude: -94.2 },
      })
      return Response.json({ places: types ? [place(name)] : [place(name), place('Hiking Trail'), place('Bike Trail Rentals')] })
    })
    const target = { id:'day-4', city:'St Cloud', region:'MN', date:'2099-06-16', timeZone:'America/Chicago', center:[-94.2,45.55] as [number,number] }
    expect(await supplementPlaces(payload,target)).toEqual({stop:1,gas:1,camp:1,trail:1})
    expect(await supplementPlaces(payload,target)).toEqual({stop:0,gas:0,camp:0,trail:0})
    const bike = (await payload.find({collection:'discoveries',where:{title:{equals:'Prairie Bike Trail'}}})).docs[0]
    expect(bike).toMatchObject({kind:'trail',trailTags:['bike'],_status:'published'})
    expect(bike.distanceM).toBeFalsy()
    expect(Date.parse(bike.expiresAt!)).toBeGreaterThan(Date.now())
    for (const [name,key] of [['discoveries','expiresAt'],['_discoveries_versions','version.expiresAt']]) {
      const indexes=await db.collection(name).indexes()
      expect(indexes.some(index=>index.key[key]===1 && index.expireAfterSeconds===0)).toBe(true)
    }

    // 14. wanderwheel-cache cannot be accessed over public REST API even by logged-in users
    await call('wanderwheel-cache', 'GET', undefined, owner.token, 403)
    // Paced Overpass calls add real seconds to the ingestion steps.
  }, 120_000)
})
