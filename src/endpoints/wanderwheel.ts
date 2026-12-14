import type { Endpoint, PayloadRequest, Where } from 'payload'
import type { Discovery, Trip, Stop, Ride } from '@/payload-types'
import type { MongooseAdapter } from '@payloadcms/db-mongodb'
import { createHash } from 'node:crypto'
import { z } from 'zod'
import { adminOnly } from '@/access/adminOnly'
import {
  DirectionsError,
  fetchDirectionsRoute,
  hasGoogleMapsApiKey,
  tryFetchDirectionsRoute,
} from '@/lib/wanderwheel/directions'
import { GeocodingError, searchPlaces } from '@/lib/wanderwheel/geocode'
import { GeminiError, hasGeminiApiKey } from '@/lib/wanderwheel/gemini'
import {
  hasPlacesApiKey,
  getPlaceDetails,
  PlacesError,
} from '@/lib/wanderwheel/places'
import { projectFuelStops } from '@/lib/wanderwheel/fuelStops'
import { suggestStops } from '@/lib/wanderwheel/suggestStops'
import { recommendTrails } from '@/lib/wanderwheel/recommendTrails'
import { suggestRoute } from '@/lib/wanderwheel/suggestRoute'
import { runEventsIngestion } from '@/jobs/ingestWanderwheelEvents'
import * as s from '@/lib/wanderwheel/schema'

class Problem extends Error {
  constructor(
    public status: number,
    code: string,
  ) {
    super(code)
  }
}
function fail(status = 404, code = 'NOT_FOUND'): never {
  throw new Problem(status, code)
}
function json(data: unknown, status = 200) {
  return Response.json(data, { status, headers: { 'Cache-Control': 'private, no-store' } })
}
const id = (v: string | { id: string }) => (typeof v === 'string' ? v : v.id)
const objectId = z.string().regex(/^[a-f0-9]{24}$/)
const sharing = () => process.env.WANDERWHEEL_SHARING === 'true'
const card = (d: Discovery) => ({
  id: d.id,
  name: d.title,
  kind: d.kind,
  point: d.point,
  difficulty: d.difficulty,
  distanceM: d.distanceM,
  gainM: d.gainM,
  startsAt: d.startsAt,
  endsAt: d.endsAt,
  timeZone: d.timeZone,
})
const serializeStop = (d: Stop, done = false) => {
  const data = s.savedStop.parse(d.body)
  return {
    ...data,
    id: d.id,
    revision: d.revision,
    authorId: id(d.creator),
    status: data.visitedAt || done ? 'logged' : 'planned',
    distanceM: (d.body as { distanceM?: number }).distanceM,
  }
}
const serializeRide = (d: Ride) => ({
  ...s.ride.parse(d.body),
  id: d.id,
  authorId: id(d.creator),
  kind: 'ride',
})

async function handle(req: PayloadRequest, action: string) {
  const { payload, user } = req
  if (action === 'config')
    return json({
      apiVersion: '1',
      capabilities: {
        trips: true,
        rides: true,
        sharing: sharing(),
        directions: hasGoogleMapsApiKey(),
        places: hasPlacesApiKey(),
        fuelStops: hasGoogleMapsApiKey(),
        aiSuggestions: hasGeminiApiKey(),
      },
    })
  if (!user || user.collection !== 'users') fail(401, 'SIGN_IN_REQUIRED')
  const uid = user.id
  req.context.wanderwheel = true
  const opts = { req, user, overrideAccess: false, depth: 0 } as const
  const p = req.routeParams ?? {}
  const q = new URL(req.url!).searchParams
  const page = z.coerce
    .number()
    .int()
    .min(1)
    .max(100000)
    .parse(q.get('page') ?? 1)
  const limit = z.coerce
    .number()
    .int()
    .min(1)
    .max(100)
    .parse(q.get('limit') ?? 20)
  const paged = (docs: unknown[], totalDocs = docs.length) => ({
    docs: docs.slice((page - 1) * limit, page * limit),
    page,
    limit,
    totalDocs,
    hasNextPage: page * limit < totalDocs,
  })
  const input = ['POST', 'PATCH', 'PUT'].includes(req.method!) ? await req.json?.() : undefined
  const db = (payload.db as MongooseAdapter).collections
  async function conditional(
    collection: 'trips' | 'stops' | 'trip-shares',
    key: string,
    revision: number,
    fields: Record<string, unknown>,
    other: Record<string, unknown> = {},
  ) {
    // One MongoDB compare-and-set after authorization and schema validation. Generic updates are disabled.
    const result = await db[collection].updateOne(
      { _id: key, revision, ...other },
      { $set: fields, $inc: { revision: 1 } },
    )
    if (!result.matchedCount) fail(412, 'REVISION_CONFLICT')
  }
  const expected = () => {
    const match = req.headers.get('if-match')?.match(/^"(\d+)"$/)
    if (!match) fail(412, 'REVISION_REQUIRED')
    return Number(match[1])
  }
  const visible: Where = { or: [{ creator: { equals: uid } }, { 'members.user': { equals: uid } }] }
  function summary(t: Trip) {
    const { days, route: _route, ...rest } = s.details.parse(t.body)
    return {
      ...rest,
      id: t.id,
      revision: t.revision,
      myRole: id(t.creator) === uid ? 'owner' : t.members?.find((m) => id(m.user) === uid)?.role,
      startDate: days[0].date,
      endDate: days.at(-1)!.date,
      destination: [days.at(-1)!.city, days.at(-1)!.region].join(', '),
      dayCount: days.length,
    }
  }
  async function discovery(key: string) {
    const d = await payload.findByID({
      ...opts,
      collection: 'discoveries',
      id: key,
      disableErrors: true,
    })
    if (!d || d._status !== 'published') fail()
    return d
  }
  async function nearby(
    center: [number, number],
    date: string,
    timeZone: string,
    radius: number,
    kind: string,
  ) {
    const where: Where = {
      _status: { equals: 'published' },
      point: { near: [...center, radius * 1000, 0].join(',') },
    }
    if (kind !== 'all') where.kind = { in: kind === 'stop' ? ['stop', 'camp'] : [kind] }
    const { docs } = await payload.find({
      ...opts,
      collection: 'discoveries',
      where,
      pagination: false,
    })
    const distance = (d: Discovery) => {
      const rad = Math.PI / 180
      return (
        Math.sin(((center[1] - d.point[1]) * rad) / 2) ** 2 +
        Math.cos(center[1] * rad) *
          Math.cos(d.point[1] * rad) *
          Math.sin(((center[0] - d.point[0]) * rad) / 2) ** 2
      )
    }
    return docs
      .filter(
        (d) =>
          d.kind !== 'event' ||
          (d.startsAt &&
            d.endsAt &&
            s.localDate(d.startsAt, timeZone) <= date &&
            s.localDate(new Date(Date.parse(d.endsAt) - 1).toISOString(), timeZone) >= date),
      )
      .sort((a, b) => distance(a) - distance(b) || a.id.localeCompare(b.id))
  }
  if (action === 'geocode') {
    const query = z.string().trim().min(2).max(100).parse(q.get('query') ?? '')
    try {
      return json({ results: await searchPlaces(query) })
    } catch (error) {
      if (error instanceof GeocodingError)
        fail(error.status, error.status === 503 ? 'GEOCODER_UNAVAILABLE' : 'INVALID_INPUT')
      throw error
    }
  }
  if (action === 'directions') {
    const { points } = z.strictObject({ points: z.array(s.point).min(2).max(100) }).parse(input)
    try {
      return json(await fetchDirectionsRoute(points, { payload, signal: req.signal }))
    } catch (error) {
      if (error instanceof DirectionsError)
        fail(
          error.status,
          error.status === 503 ? 'DIRECTIONS_UNAVAILABLE' : 'ROUTE_NOT_FOUND',
        )
      throw error
    }
  }
  if (action === 'routeSuggest') {
    const suggestInput = s.routeSuggestInput.parse(input)
    try {
      return json(await suggestRoute(suggestInput, payload, req.signal))
    } catch (error) {
      if (error instanceof GeminiError)
        fail(error.status, error.status === 503 ? 'AI_UNAVAILABLE' : 'INVALID_INPUT')
      if (error instanceof DirectionsError)
        fail(
          error.status,
          error.status === 503 ? 'DIRECTIONS_UNAVAILABLE' : 'ROUTE_NOT_FOUND',
        )
      throw error
    }
  }
  if (action === 'placeDetails') {
    const placeId = z.string().trim().min(1).max(200).parse(p.placeId)
    try {
      return json(await getPlaceDetails(placeId, 'pro', payload, req.signal))
    } catch (error) {
      if (error instanceof PlacesError)
        fail(error.status, error.status === 404 ? 'NOT_FOUND' : 'PLACES_UNAVAILABLE')
      throw error
    }
  }
  if (action === 'adminIngestEvents') {
    if (!adminOnly({ req })) fail(403, 'ADMIN_REQUIRED')
    return json(await runEventsIngestion(payload, (input as object) || {}))
  }
  if (action === 'nearby') {
    const center = s.point.parse([Number(q.get('lng') ?? NaN), Number(q.get('lat') ?? NaN)])
    return json(
      paged(
        (
          await nearby(
            center,
            z.iso.date().parse(q.get('date')),
            s.zone.parse(q.get('timeZone')),
            z.coerce
              .number()
              .positive()
              .max(50)
              .parse(q.get('radiusKm') ?? 15),
            z.enum(['all', 'trail', 'event', 'stop', 'camp']).parse(q.get('kind') ?? 'all'),
          )
        ).map(card),
      ),
    )
  }
  if (action === 'discovery') {
    const d = await discovery(objectId.parse(p.key))
    return json({
      ...card(d),
      summary: d.summary,
      route: d.route,
      profile: d.profile,
      sourceUrl: d.sourceUrl,
      attribution: d.attribution,
      imageId: d.image && id(d.image),
    })
  }
  if (action === 'list') {
    const result = await payload.find({
      ...opts,
      collection: 'trips',
      where: visible,
      page,
      limit,
      sort: '-updatedAt',
    })
    return json({
      docs: result.docs.map(summary),
      page,
      limit,
      totalDocs: result.totalDocs,
      hasNextPage: result.hasNextPage,
    })
  }
  const request = (clientId: string, data: unknown) => ({
    requestKey: uid + '-' + clientId,
    digest: createHash('sha256')
      .update(JSON.stringify([p.trip, data]))
      .digest('hex'),
  })
  async function once<T extends 'trips' | 'rides' | 'stops'>(
    collection: T,
    key: ReturnType<typeof request>,
    create: () => Promise<{ trips: Trip; rides: Ride; stops: Stop }[T]>,
  ) {
    const lookup = async () =>
      (
        await payload.find({
          ...opts,
          collection,
          where: { requestKey: { equals: key.requestKey } },
          limit: 1,
        })
      ).docs[0]
    let doc = await lookup()
    if (!doc) {
      try {
        return await create()
      } catch (error) {
        doc = await lookup()
        if (!doc) throw error
      }
    }
    if (doc.digest !== key.digest) fail(409, 'CLIENT_ID_REUSED')
    return doc as { trips: Trip; rides: Ride; stops: Stop }[T]
  }
  if (action === 'create') {
    const { clientId, ...raw } = s.tripCreate.parse(input)
    const body = s.details.parse(raw),
      key = request(clientId, body)
    return json(
      summary(
        await once('trips', key, async () => {
          let finalBody = body
          if (!body.route) {
            const fetched = await tryFetchDirectionsRoute([
              body.originPoint,
              ...body.days.map((d) => d.center),
            ])
            if (fetched) {
              finalBody = s.details.parse({
                ...body,
                route: fetched.route,
                ...(body.plannedDistanceM === 0 && fetched.distanceM > 0
                  ? { plannedDistanceM: fetched.distanceM }
                  : {}),
              })
            }
          }
          return payload.create({
            ...opts,
            collection: 'trips',
            data: { revision: 1, creator: uid, body: finalBody, ...key },
          })
        }),
      ),
      201,
    )
  }
  const trip = objectId.parse(p.trip)
  const t = (
    await payload.find({
      ...opts,
      collection: 'trips',
      where: { and: [visible, { id: { equals: trip } }] },
      limit: 1,
    })
  ).docs[0]
  if (!t) fail()
  const info = summary(t),
    data = s.details.parse(t.body)
  if (!info.myRole || t.id !== trip) fail()
  const people = [id(t.creator), ...(t.members ?? []).map((m) => id(m.user))]
  if (action === 'trip')
    return json({
      ...info,
      days: data.days,
      members: [
        { user: people[0], role: 'owner' },
        ...(t.members ?? []).map((m) => ({ user: id(m.user), role: m.role })),
      ],
    })
  if (action === 'route') {
    let route = data.route ?? null
    if (!route) {
      const fetched = await tryFetchDirectionsRoute([
        data.originPoint,
        ...data.days.map((d) => d.center),
      ])
      if (fetched) {
        route = fetched.route
        await db.trips
          ?.updateOne(
            { _id: trip, 'body.route': { $exists: false } },
            { $set: { 'body.route': route } },
          )
          .catch(() => {})
      }
    }
    return json({ ...info, waypoints: data.days.map((d) => d.center), route })
  }
  if (action === 'fuelStops') {
    const fuelOptions = s.fuelStopsInput.parse(input || {})
    let coordinates = data.route?.coordinates
    if (!coordinates || coordinates.length < 2) {
      const fetched = await tryFetchDirectionsRoute(
        [data.originPoint, ...data.days.map((d) => d.center)],
        { payload, signal: req.signal },
      )
      if (fetched) {
        coordinates = fetched.route.coordinates
      }
    }
    if (!coordinates || coordinates.length < 2) {
      fail(422, 'ROUTE_UNAVAILABLE')
    }
    return json(
      await projectFuelStops({
        coordinates,
        ...fuelOptions,
        payload,
        signal: req.signal,
      }),
    )
  }
  if (action === 'suggestStops') {
    const dayId = q.get('dayId') ?? undefined
    const kind = z.enum(['all', 'stop', 'camp', 'food', 'scenic']).parse(q.get('kind') ?? 'all')
    const query = q.get('q') ?? undefined
    const reqLimit = z.coerce.number().int().min(1).max(20).parse(q.get('limit') ?? 10)
    return json(
      await suggestStops({
        trip: t,
        dayId,
        kind,
        query,
        limit: reqLimit,
        payload,
        signal: req.signal,
      }),
    )
  }
  if (action === 'suggestTrails') {
    const trailOptions = s.trailRecommendInput.parse({ ...((input as object) || {}), dayId: p.day })
    return json(
      await recommendTrails({
        trip: t,
        input: trailOptions,
        payload,
        signal: req.signal,
      }),
    )
  }
  if (action === 'edit' || action === 'members') {
    if (info.myRole !== 'owner') fail(403, 'OWNER_REQUIRED')
    if (action === 'members') {
      const members = s.members.parse(input)
      if (new Set([uid, ...members.map((m) => m.user)]).size !== members.length + 1)
        fail(422, 'INVALID_MEMBERS')
      // Internal existence check only, never return user documents.
      const users = await payload.find({
        req,
        collection: 'users',
        depth: 0,
        overrideAccess: true,
        where: { id: { in: members.map((m) => m.user) } },
        limit: 50,
      })
      // Any existing user may join a trip; the count check rejects unknown IDs.
      if (users.docs.length !== members.length) fail(422, 'INVALID_MEMBERS')
      await conditional('trips', trip, expected(), { members }, { creator: uid })
    } else {
      const patch = s.tripPatch.parse(input)
      let nextBody = s.details.parse({ ...data, ...patch })
      if (patch.originPoint && !patch.route) {
        const fetched = await tryFetchDirectionsRoute([
          nextBody.originPoint,
          ...nextBody.days.map((d) => d.center),
        ])
        if (fetched) {
          nextBody = s.details.parse({ ...nextBody, route: fetched.route })
        } else {
          const { route: _staleRoute, ...withoutRoute } = nextBody
          nextBody = s.details.parse(withoutRoute)
        }
      }
      await conditional('trips', trip, expected(), { body: nextBody }, { creator: uid })
    }
    return json(summary(await payload.findByID({ ...opts, collection: 'trips', id: trip })))
  }
  const dayFor = (key: unknown) => data.days.find((d) => d.id === key) ?? fail(422, 'INVALID_DAY')
  const scope: Where = { trip: { equals: trip } }
  if (action === 'day' || action === 'log') {
    const day = action === 'day' ? dayFor(p.day) : null
    const where: Where = day ? { ...scope, dayId: { equals: day.id } } : scope
    const [{ docs: stops }, { docs: rides }] = await Promise.all([
      payload.find({ ...opts, collection: 'stops', where, pagination: false, sort: ['at', 'id'] }),
      payload.find({ ...opts, collection: 'rides', where, pagination: false }),
    ])
    const done = new Set(rides.map((r) => r.stop && id(r.stop)))
    const timeline = stops.map((d) => serializeStop(d, done.has(d.id)))
    if (!day) {
      const saved = rides.map(serializeRide)
      const entries = [
        ...saved.map((r) => ({ ...r, at: r.startedAt })),
        ...timeline.filter((d) => d.visitedAt).map((d) => ({ ...d, at: d.visitedAt! })),
      ].sort((a, b) => Date.parse(b.at) - Date.parse(a.at) || a.id.localeCompare(b.id))
      return json({
        ...paged(entries),
        rideCount: saved.length,
        totalRideDistanceM: saved.reduce((a, r) => a + r.distanceM, 0),
      })
    }
    const picks = await nearby(day.center, day.date, day.timeZone, 15, 'all').catch((error) => {
      payloadError(req, error)
      return null
    })
    return json({
      apiVersion: '1',
      trip: info,
      day: { ...day, number: data.days.indexOf(day) + 1 },
      timeline,
      nearby:
        picks
          ?.sort((a, b) => (b.rank ?? 0) - (a.rank ?? 0))
          .slice(0, 2)
          .map(card) ?? [],
      nearbyStatus: picks ? 'ok' : 'unavailable',
    })
  }
  if (action.startsWith('share')) {
    if (!sharing()) fail()
    const now = new Date().toISOString()
    const active: Where = {
      and: [
        scope,
        { expiresAt: { greater_than: now } },
        { revokedAt: { exists: false } },
        { or: [{ creator: { equals: uid } }, { recipients: { in: [uid] } }] },
      ],
    }
    if (action === 'shareStart') {
      const body = s.share.parse(input)
      if (body.recipients.some((r) => r === uid || !people.includes(r)))
        fail(422, 'INVALID_RECIPIENT')
      const expiresAt = new Date(Date.now() + 60000 * body.durationMinutes).toISOString()
      const doc = await payload.create({
        ...opts,
        collection: 'trip-shares',
        data: { revision: 1, trip, creator: uid, body: {}, expiresAt, recipients: body.recipients },
      })
      return json({ id: doc.id, expiresAt }, 201)
    }
    const { docs } = await payload.find({
      ...opts,
      collection: 'trip-shares',
      where: active,
      pagination: false,
    })
    const available = docs.filter(
      (d) =>
        id(d.trip) === trip &&
        !d.revokedAt &&
        Date.parse(d.expiresAt) > Date.now() &&
        people.includes(id(d.creator)) &&
        (id(d.creator) === uid || d.recipients.some((r) => id(r) === uid)),
    )
    if (action === 'shareList')
      return json(
        paged(
          available.map((d) => ({ id: d.id, senderId: id(d.creator), expiresAt: d.expiresAt })),
        ),
      )
    const session = available.find((d) => d.id === p.key) ?? fail()
    if (action === 'shareRead')
      return json({
        title: info.title,
        dayId: data.currentDayId,
        expiresAt: session.expiresAt,
        observedAt: session.observedAt,
        location:
          session.observedAt && Date.parse(session.observedAt) > Date.now() - 120000
            ? s.sample.parse(session.body).point
            : null,
      })
    if (id(session.creator) !== uid) fail(403, 'SENDER_REQUIRED')
    const revoke = action === 'shareEnd'
    const sample = revoke ? null : s.sample.parse(input)
    if (
      sample &&
      (Date.parse(sample.observedAt) > Date.now() ||
        Date.parse(sample.observedAt) < Date.now() - 120000 ||
        Date.parse(sample.observedAt) < Date.parse(session.createdAt) ||
        (session.observedAt && Date.parse(sample.observedAt) <= Date.parse(session.observedAt)))
    )
      fail(422, 'INVALID_SAMPLE')
    await conditional(
      'trip-shares',
      session.id,
      session.revision,
      revoke ? { revokedAt: now, body: {} } : { body: sample, observedAt: sample!.observedAt },
      { creator: uid, expiresAt: { $gt: new Date() } },
    )
    return revoke ? new Response(null, { status: 204 }) : json({ observedAt: sample!.observedAt })
  }
  if (info.myRole === 'viewer') fail(403, 'EDITOR_REQUIRED')
  async function existing(key: string) {
    const doc = await payload.findByID({
      ...opts,
      collection: 'stops',
      id: key,
      disableErrors: true,
    })
    if (!doc || id(doc.trip) !== trip) fail()
    return doc
  }
  function validateDay(key: string, ...times: (string | undefined)[]) {
    const day = dayFor(key)
    if (times.some((at) => at && s.localDate(at, day.timeZone) !== day.date))
      fail(422, 'DATE_OUTSIDE_DAY')
  }
  if (action === 'ride') {
    const body = s.ride.parse(input)
    validateDay(body.dayId, body.startedAt)
    const key = request(body.clientId, body)
    const result = await once('rides', key, async () => {
      if (body.stopId) {
        const linked = s.savedStop.parse((await existing(body.stopId)).body)
        if (
          linked.kind !== 'trail' ||
          linked.dayId !== body.dayId ||
          linked.discoveryId !== body.discoveryId
        )
          fail(422, 'INVALID_TRAIL')
      } else if (body.discoveryId && (await discovery(body.discoveryId)).kind !== 'trail')
        fail(422, 'INVALID_TRAIL')
      return payload.create({
        ...opts,
        collection: 'rides',
        data: {
          revision: 1,
          ...key,
          creator: uid,
          trip,
          body,
          dayId: body.dayId,
          at: body.startedAt,
          stop: body.stopId,
        },
      })
    })
    return json(serializeRide(result), 201)
  }
  if (action === 'stopEdit') {
    const old = await existing(objectId.parse(p.key))
    const body = { ...(old.body as object), ...s.stopPatch.parse(input) }
    const entry = s.savedStop.parse(body)
    validateDay(entry.dayId, entry.scheduledAt, entry.visitedAt)
    if (entry.dayId !== old.dayId && entry.kind === 'trail') fail(422, 'TRAIL_DAY_FIXED')
    await conditional(
      'stops',
      old.id,
      expected(),
      { body, dayId: entry.dayId, at: entry.scheduledAt ?? entry.visitedAt },
      { trip },
    )
    return json(serializeStop(await existing(old.id)))
  }
  const { clientId, ...raw } = s.stopCreate.parse(input)
  const entry = s.stop.parse(raw)
  validateDay(entry.dayId, entry.scheduledAt, entry.visitedAt)
  const key = request(clientId, entry)
  return json(
    serializeStop(
      await once('stops', key, async () => {
        const d = entry.discoveryId ? await discovery(entry.discoveryId) : null
        if (d && d.kind !== entry.kind) fail(422, 'INVALID_KIND')
        const body = d ? { ...entry, name: d.title, point: d.point, distanceM: d.distanceM } : entry
        return payload.create({
          ...opts,
          collection: 'stops',
          data: {
            revision: 1,
            ...key,
            creator: uid,
            trip,
            body,
            dayId: entry.dayId,
            at: (entry.scheduledAt ?? entry.visitedAt)!,
          },
        })
      }),
    ),
    201,
  )
}

const base = '/trips/:trip'
const shares = base + '/shares'
const routes: [Endpoint['method'], string, string][] = [
  ['get', '/config', 'config'],
  ['get', '/geocode', 'geocode'],
  ['post', '/directions', 'directions'],
  ['post', '/routes/suggest', 'routeSuggest'],
  ['get', '/places/:placeId', 'placeDetails'],
  ['post', '/admin/ingest-events', 'adminIngestEvents'],
  ['get', '/nearby', 'nearby'],
  ['get', '/discoveries/:key', 'discovery'],
  ['get', '/trips', 'list'],
  ['post', '/trips', 'create'],
  ['get', base, 'trip'],
  ['patch', base, 'edit'],
  ['put', base + '/members', 'members'],
  ['get', base + '/route', 'route'],
  ['get', base + '/days/:day', 'day'],
  ['get', base + '/logbook', 'log'],
  ['post', base + '/rides', 'ride'],
  ['post', base + '/stops', 'stop'],
  ['patch', base + '/stops/:key', 'stopEdit'],
  ['get', base + '/suggest-stops', 'suggestStops'],
  ['post', base + '/days/:day/suggest-trails', 'suggestTrails'],
  ['post', base + '/fuel-stops', 'fuelStops'],
  ['post', shares, 'shareStart'],
  ['get', shares, 'shareList'],
  ['delete', shares + '/:key', 'shareEnd'],
  ['put', shares + '/:key/location', 'shareWrite'],
  ['get', shares + '/:key/location', 'shareRead'],
]
export const mobileEndpoints: Endpoint[] = routes.map(([method, path, action]) => ({
  method,
  path: '/mobile/v1' + path,
  handler: async (req) => {
    try {
      return await handle(req, action)
    } catch (error) {
      const problem =
        error instanceof Problem
          ? error
          : error instanceof z.ZodError || error instanceof SyntaxError
            ? new Problem(422, 'INVALID_INPUT')
            : new Problem(500, 'REQUEST_FAILED')
      if (problem.status === 500) payloadError(req, error)
      return json(
        {
          error: {
            code: problem.message,
            message: problem.message.replaceAll('_', ' ').toLowerCase(),
          },
        },
        problem.status,
      )
    } finally {
      delete req.context.wanderwheel
    }
  },
}))

function payloadError(req: PayloadRequest, error: unknown) {
  req.payload.logger.error(
    { type: error instanceof Error ? error.name : 'unknown' },
    'Mobile operation failed',
  )
}
