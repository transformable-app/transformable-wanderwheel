import { planStops } from '@/lib/wanderwheel/planStops'
import type { Endpoint, PayloadRequest, Where } from 'payload'
import { initTransaction, commitTransaction, killTransaction } from 'payload'
import { deleteTripChildren, unlinkStopRides } from '@/collections/Wanderwheel'
import type { Discovery, Trip, Stop, Ride } from '@/payload-types'
import type { MongooseAdapter } from '@payloadcms/db-mongodb'
import {
  readPlanState,
  revisePlan,
  validatePlan,
  type PlanSnapshot,
} from '@/lib/wanderwheel/planChat'
import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { tripSlug } from '@/lib/wanderwheel/tripSlug'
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
import { hasPlacesApiKey, getPlaceDetails, PlacesError } from '@/lib/wanderwheel/places'
import { projectFuelStops } from '@/lib/wanderwheel/fuelStops'
import { routeDays } from '@/lib/wanderwheel/routeDays'
import { publishTripPlan } from '@/lib/wanderwheel/publishTripPlan'
import { planRouteDetails } from '@/lib/wanderwheel/planRouteDetails'
import { suggestStops } from '@/lib/wanderwheel/suggestStops'
import { recommendTrails } from '@/lib/wanderwheel/recommendTrails'
import { suggestRoute } from '@/lib/wanderwheel/suggestRoute'
import { buildDayBriefing } from '@/lib/wanderwheel/briefing'
import { hasNrelApiKey } from '@/lib/wanderwheel/evStops'
import { fetchJellyfinNowPlaying, hasJellyfinConfigured } from '@/lib/wanderwheel/jellyfin'
import { buildDemoSnapshot } from '@/lib/wanderwheel/demoTrip'
import { getCached, setCached } from '@/lib/wanderwheel/cache'
import { runEventsIngestion } from '@/jobs/ingestWanderwheelEvents'
import * as s from '@/lib/wanderwheel/schema'
import { inviteEmail } from '@/lib/wanderwheel/inviteEmail'
import { getConfiguredPublicSiteURL } from '@/utilities/getURL'
import {
  FREE_AI_PROMPTS,
  FREE_MAX_TRIPS,
  FREE_LIFETIME_TRIPS,
  isWanderwheelPaidUser,
  type UserEntitlements,
} from '@/lib/wanderwheel/pricing'
import { allowedWanderwheelProductsByPlan } from '@/lib/wanderwheel/revenuecat'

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
  revision: d.revision,
  authorId: id(d.creator),
  kind: 'ride',
})

// Fire-and-forget trip enrichment: pre-warms route geometry, fuel-stop caches and upcoming-day
// catalog ingestion in the background so mobile views open instantly. Deduped per trip + day
// centers for 6 hours; never allowed to fail the user request.
async function maybeQueueTripEnrichment(
  req: PayloadRequest,
  tripId: string,
  dayCenters: [number, number][],
  publishPlan = false,
) {
  try {
    const marker =
      'enrich:' +
      tripId +
      ':' +
      createHash('sha256')
        .update(dayCenters.map((c) => c.join(',')).join(';'))
        .digest('hex')
        .slice(0, 12)
    if (await getCached(req.payload, marker)) return
    await req.payload.jobs.queue({
      task: 'enrichWanderwheelTrip',
      input: { tripId, publishPlan },
    })
    await setCached(req.payload, marker, 'job', true, 6 * 3600)
  } catch {
    // Enrichment is best-effort; the mobile request must not fail because of it.
  }
}

async function capabilitiesSnapshot(payload: PayloadRequest['payload']) {
  return {
    trips: true,
    rides: true,
    sharing: sharing(),
    directions: hasGoogleMapsApiKey(),
    places: hasPlacesApiKey(),
    fuelStops: hasGoogleMapsApiKey(),
    evChargers: hasNrelApiKey(),
    aiSuggestions: hasGeminiApiKey(),
    jellyfin: await hasJellyfinConfigured(payload),
  }
}

async function handle(req: PayloadRequest, action: string) {
  const { payload, user } = req
  if (action === 'config')
    return json({
      apiVersion: '1',
      capabilities: await capabilitiesSnapshot(payload),
    })
  if (action === 'demo') {
    const snapshot = await buildDemoSnapshot(payload)
    return json(snapshot)
  }
  if (!user || user.collection !== 'users') fail(401, 'SIGN_IN_REQUIRED')
  if (action === 'me') {
    const userDoc = await payload.findByID({
      collection: 'users',
      id: user.id,
      depth: 0,
      overrideAccess: true,
    })
    const roleNames = Array.isArray(userDoc.roleNames) ? userDoc.roleNames : []
    const stored = (userDoc as { entitlements?: UserEntitlements | null }).entitlements
    const entitlements: UserEntitlements = stored
      ? {
          tier: stored.tier ?? 'free',
          expiresAt: stored.expiresAt ?? null,
          source: stored.source ?? null,
        }
      : {}
    const isPro = isWanderwheelPaidUser({ roleNames, entitlements })
    return json({
      id: user.id,
      email: user.email,
      name: userDoc.name ?? null,
      roleNames,
      capabilities: await capabilitiesSnapshot(payload),
      revenuecatId:
        (userDoc as { revenuecatId?: string | null }).revenuecatId?.trim() || String(user.id),
      billingProducts: allowedWanderwheelProductsByPlan(),
      entitlements,
      isPro,
      freeLimits: { trips: FREE_MAX_TRIPS, aiPrompts: FREE_AI_PROMPTS },
    })
  }
  if (action === 'jellyfinNowPlaying') {
    const nowPlaying = await fetchJellyfinNowPlaying(payload, req.signal)
    return json({ nowPlaying })
  }
  const uid = user.id
  const follower = user.roleNames?.includes('Wanderwheel Follower')
  const paidUser = isWanderwheelPaidUser({
    roleNames: Array.isArray(user.roleNames) ? user.roleNames : [],
    entitlements: (user as { entitlements?: UserEntitlements }).entitlements,
  })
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
    collection: 'trips' | 'stops' | 'rides' | 'trip-shares',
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
  async function summary(t: Trip) {
    const { days, route: _route, ...rest } = s.details.parse(t.body)
    let slug = t.slug
    if (!slug) {
      // Older records can arrive after startup. Persist the exact link before
      // returning it, without changing journal revision or overwriting a concurrent backfill.
      const saved = await db.trips.findOneAndUpdate(
        { _id: t.id, slug: { $in: [null, ''] } },
        { $set: { slug: tripSlug(rest.title, t.requestKey ?? t.id) } },
        { new: true, timestamps: false, projection: { slug: 1 } },
      )
      slug = saved?.slug ?? (await db.trips.findById(t.id, { slug: 1 }))?.slug
      if (!slug) fail()
    }
    return {
      ...rest,
      progressSettings: rest.progressSettings ?? s.defaultProgressSettings,
      arrivedDayIds: rest.arrivedDayIds ?? [],
      id: t.id,
      slug,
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
  async function validateMedia(mediaIds: string[] | undefined) {
    if (!mediaIds?.length) return
    const found = await payload.find({
      ...opts,
      collection: 'media',
      where: { id: { in: mediaIds } },
      limit: mediaIds.length,
    })
    if (found.docs.length !== mediaIds.length) fail(422, 'INVALID_MEDIA')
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
    const query = z
      .string()
      .trim()
      .min(2)
      .max(100)
      .parse(q.get('query') ?? '')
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
        fail(error.status, error.status === 503 ? 'DIRECTIONS_UNAVAILABLE' : 'ROUTE_NOT_FOUND')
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
        fail(error.status, error.status === 503 ? 'DIRECTIONS_UNAVAILABLE' : 'ROUTE_NOT_FOUND')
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
            z
              .enum(['all', 'trail', 'event', 'stop', 'camp', 'utility'])
              .parse(q.get('kind') ?? 'all'),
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
      ...(follower && !paidUser ? { followerId: uid } : {}),
      docs: await Promise.all(result.docs.map(summary)),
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
    const { clientId, autoPlan, ...raw } = s.tripCreate.parse(input)
    const body = s.details.parse(raw),
      key = request(clientId, autoPlan ? { ...body, autoPlan } : body)
    const saveTrip = async () => {
      let finalBody = autoPlan ? await planRouteDetails(body, req.signal) : body
      if (!finalBody.route) {
        const fetched = await tryFetchDirectionsRoute(
          [finalBody.originPoint, ...finalBody.days.map((d) => d.center)],
          { payload, signal: req.signal },
        )
        if (fetched) {
          finalBody = s.details.parse({
            ...finalBody,
            route: fetched.route,
            ...((body.plannedDistanceM === 0 || finalBody !== body) && fetched.distanceM > 0
              ? { plannedDistanceM: fetched.distanceM }
              : {}),
          })
        }
      }
      return payload
        .create({
          ...opts,
          collection: 'trips',
          data: { revision: 1, creator: uid, createdOnPaidPlan: paidUser, body: finalBody, ...key },
        })
        .then((created) => {
          void maybeQueueTripEnrichment(
            req,
            String(created.id),
            finalBody.days.map((d) => d.center),
            autoPlan,
          )
          return created
        })
    }
    const createdTrip = await once('trips', key, async () => {
      if (paidUser) return saveTrip()
      const owned = async () =>
        (
          await payload.count({
            collection: 'trips',
            where: { creator: { equals: uid } },
            overrideAccess: true,
            req,
          })
        ).totalDocs >= FREE_MAX_TRIPS
      if (await owned()) fail(402, 'SUBSCRIPTION_REQUIRED')

      // Reserve before route planning, including on standalone Mongo. A crashed
      // worker's lease expires, but its slot remains charged to prevent overuse.
      const reservation = new Date(Date.now() + 15 * 60_000)
      const result = await db.users.updateOne(
        {
          _id: uid,
          $and: [
            {
              $or: [
                { freeTripsCreated: { $exists: false } },
                { freeTripsCreated: { $lt: FREE_LIFETIME_TRIPS } },
              ],
            },
            { $or: [{ freeTripReservation: null }, { freeTripReservation: { $lte: new Date() } }] },
          ],
        },
        { $inc: { freeTripsCreated: 1 }, $set: { freeTripReservation: reservation } },
      )
      if (!result.matchedCount) {
        const account = await db.users.findById(uid, { freeTripsCreated: 1 })
        if (account?.freeTripsCreated >= FREE_LIFETIME_TRIPS) fail(402, 'FREE_TRIP_LIMIT_REACHED')
        fail(409, 'TRIP_CREATION_IN_PROGRESS')
      }
      let saved = false
      try {
        // Another request may have completed between the first check and reservation.
        if (await owned()) fail(402, 'SUBSCRIPTION_REQUIRED')
        const created = await saveTrip()
        saved = true
        return created
      } finally {
        await db.users.updateOne(
          { _id: uid, freeTripReservation: reservation },
          { $unset: { freeTripReservation: 1 }, ...(!saved && { $inc: { freeTripsCreated: -1 } }) },
        )
      }
    })
    if (autoPlan) {
      await publishTripPlan(req, createdTrip, s.details.parse(createdTrip.body).days, 'create')
    }
    return json(await summary(createdTrip), 201)
  }
  const trip = objectId.parse(p.trip)
  // Keep the bounded invite list and membership on one document so redemption
  // cannot consume a link without granting access (even on standalone Mongo).
  const memberRole = z.enum(['viewer', 'editor'])
  const pendingInvite = z.object({
    id: z.string(),
    hash: z.string(),
    email: z.string().nullish(),
    role: memberRole,
    expiresAt: z.string(),
    creator: z.string(),
  })
  const hashToken = (token: string) => createHash('sha256').update(token).digest('hex')
  async function readInvites() {
    const row = await db.trips.findById(trip, { inviteState: 1, creator: 1 })
    if (!row) fail()
    const state = z
      .object({ version: z.string(), pending: pendingInvite.array() })
      .nullish()
      .parse(row.inviteState)
    return {
      guard: { 'inviteState.version': state?.version ?? null, creator: row.creator },
      pending: (state?.pending ?? []).filter(
        (i) => i.creator === String(row.creator) && Date.parse(i.expiresAt) > Date.now(),
      ),
    }
  }
  if (action === 'inviteRedeem') {
    const token = z
      .string()
      .min(1)
      .max(2048)
      .parse((input as { token?: unknown })?.token)
    const { guard, pending } = await readInvites()
    const invite = pending.find((i) => i.hash === hashToken(token))
    if (!invite) fail(403, 'INVITE_INVALID')
    if (invite.email && invite.email !== user.email.trim().toLowerCase())
      fail(403, 'INVITE_EMAIL_MISMATCH')
    const target = await payload.findByID({
      req,
      depth: 0,
      collection: 'trips',
      id: trip,
      overrideAccess: true,
      disableErrors: true,
    })
    if (!target) fail()
    if (id(target.creator) === uid)
      return json({ ok: true, tripId: trip, slug: target.slug, role: 'owner' })
    const members = (target.members ?? []).map((m) => ({ user: id(m.user), role: m.role }))
    const current = members.find((m) => m.user === uid)
    if (!current) members.push({ user: uid, role: invite.role })
    else if (invite.role === 'editor') current.role = 'editor'
    if (members.length > 50) fail(422, 'MEMBER_LIMIT')
    await conditional(
      'trips',
      trip,
      target.revision,
      {
        members,
        inviteState: { version: randomUUID(), pending: pending.filter((i) => i.id !== invite.id) },
      },
      guard,
    )
    return json({ ok: true, tripId: trip, slug: target.slug, role: current?.role ?? invite.role })
  }
  const t = (
    await payload.find({
      ...opts,
      collection: 'trips',
      where: { and: [visible, { id: { equals: trip } }] },
      limit: 1,
    })
  ).docs[0]
  if (!t) fail()
  const info = await summary(t),
    data = s.details.parse(t.body)
  if (!info.myRole || t.id !== trip) fail()
  const canManage = info.myRole === 'owner' || info.myRole === 'editor'
  if (action === 'progress') {
    if (info.myRole !== 'owner') fail(403, 'OWNER_REQUIRED')
    const event = s.progressInput.parse(input)
    const settings = data.progressSettings ?? s.defaultProgressSettings
    if (settings.mode !== 'gps') fail(409, 'PROGRESS_MODE_MISMATCH')
    const dbTrip = await db.trips.findById(trip, { progressState: 1 })
    const state = (dbTrip?.progressState ?? { deviceId: null, sequence: 0, clientIds: [] }) as {
      deviceId: string | null
      sequence: number
      clientIds: string[]
    }
    if (state.clientIds?.includes(event.clientId))
      return json(await summary(await payload.findByID({ ...opts, collection: 'trips', id: trip })))
    if (settings.paused) fail(409, 'PROGRESS_PAUSED')
    if (data.status === 'completed' || data.status === 'archived') fail(409, 'TRIP_TERMINAL')
    if (state.deviceId && state.deviceId !== event.deviceId) fail(409, 'DEVICE_MISMATCH')
    if (event.sequence <= (state.sequence ?? 0)) fail(409, 'STALE_SEQUENCE')
    if (data.progressUpdatedAt && Date.parse(event.observedAt) < Date.parse(data.progressUpdatedAt))
      fail(409, 'STALE_UPDATE')
    if (Date.parse(event.observedAt) > Date.now() + 5 * 60_000) fail(422, 'FUTURE_UPDATE')
    if (event.arrivedDayId && !data.days.some((day) => day.id === event.arrivedDayId))
      fail(422, 'INVALID_DAY')

    const next = { ...data, progressSettings: settings }
    if (settings.autoUpdateDistance) next.traveledDistanceM += event.distanceM
    if (next.traveledDistanceM > 100_000_000) fail(422, 'INVALID_DISTANCE')
    if (settings.autoDetectArrivals && event.arrivedDayId) {
      next.arrivedDayIds = Array.from(new Set([...(next.arrivedDayIds ?? []), event.arrivedDayId]))
    }
    if (settings.autoAdvanceDay && event.arrivedDayId &&
      data.days.findIndex(day => day.id === event.arrivedDayId) > data.days.findIndex(day => day.id === data.currentDayId))
      next.currentDayId = event.arrivedDayId
    if (
      settings.autoUpdateStatus &&
      (event.distanceM > 0 || Boolean(event.arrivedDayId)) &&
      next.status === 'planned'
    )
      next.status = 'active'
    const lastDayId = data.days.at(-1)!.id
    if (settings.autoCompleteTrip && event.arrivedDayId === lastDayId) next.status = 'completed'
    next.progressUpdatedAt = event.observedAt
    const clientIds = [...(state.clientIds ?? []), event.clientId].slice(-128)
    const result = await db.trips.updateOne(
      { _id: trip, revision: expected(), creator: uid },
      {
        $set: {
          body: next,
          progressState: { deviceId: event.deviceId, sequence: event.sequence, clientIds },
        },
        $inc: { revision: 1 },
      },
    )
    if (!result.matchedCount) fail(412, 'REVISION_CONFLICT')
    return json(await summary(await payload.findByID({ ...opts, collection: 'trips', id: trip })))
  }
  const managerFilter =
    info.myRole === 'owner'
      ? { creator: uid }
      : { members: { $elemMatch: { user: uid, role: 'editor' } } }
  const chat = readPlanState(t.planChat)
  const embedded = (key: string) => planStops(t, chat, []).find((stop) => stop.id === key)
  const effectiveStop = (stop: Stop) => {
    const overlay = chat.stops.find((s) => s.id === stop.id && s.baseRevision === stop.revision)
    return overlay
      ? { ...stop, body: overlay.body, dayId: overlay.body.dayId, revision: overlay.revision }
      : stop
  }
  if (['tripDelete', 'dayDelete', 'stopDelete', 'rideDelete'].includes(action)) {
    if (action === 'tripDelete' && info.myRole !== 'owner') fail(403, 'OWNER_REQUIRED')
    if (!canManage) fail(403, 'EDITOR_REQUIRED')
    const revision = expected()
    const adapter = payload.db as MongooseAdapter
    const collection =
      action === 'stopDelete' ? 'stops' : action === 'rideDelete' ? 'rides' : 'trips'
    const key = collection === 'trips' ? trip : objectId.parse(p.key)
    const virtual = collection === 'stops' ? embedded(key) : undefined
    const record =
      virtual ??
      (collection === 'trips'
        ? t
        : await payload.findByID({
            ...opts,
            collection,
            id: key,
            disableErrors: true,
          }))
    if (!record || ('trip' in record && id(record.trip) !== trip)) fail()
    if (
      collection === 'stops' &&
      chat.hiddenStops?.some((s) => s.id === key && s.baseRevision === record.revision)
    )
      fail()
    const overlay =
      collection === 'stops'
        ? chat.stops.find((stop) => stop.id === key && stop.baseRevision === record.revision)
        : undefined
    if (revision !== (overlay?.revision ?? record.revision)) fail(412, 'REVISION_CONFLICT')
    let nextBody = data
    let removedStops: Stop[] = []
    if (action === 'dayDelete') {
      if (!data.days.some((day) => day.id === p.day)) fail(404, 'NOT_FOUND')
      if (data.days.length === 1) fail(409, 'LAST_DAY_REQUIRED')
      const days = data.days.filter((day) => day.id !== p.day)
      const { route: _route, ...rest } = data
      nextBody = s.details.parse({
        ...rest,
        days,
        currentDayId: data.currentDayId === p.day ? days[0].id : data.currentDayId,
        plannedDistanceM: 0,
      })
      const route = await tryFetchDirectionsRoute(
        [nextBody.originPoint, ...days.map((day) => day.center)],
        { payload, signal: req.signal },
      )
      if (route) nextBody = { ...nextBody, route: route.route, plannedDistanceM: route.distanceM }
      const { docs } = await payload.find({
        ...opts,
        collection: 'stops',
        where: { trip: { equals: trip } },
        pagination: false,
      })
      removedStops = planStops(t, chat, docs).filter((stop) => effectiveStop(stop).dayId === p.day)
    }
    const started = await initTransaction(req)
    try {
      const transaction = await req.transactionID
      const session = transaction == null ? undefined : adapter.sessions[transaction]
      if (action === 'dayDelete') {
        const result = await db.trips.updateOne(
          { _id: trip, ...managerFilter, revision },
          {
            $set: {
              body: nextBody,
              planChat: {
                ...chat,
                stops: chat.stops.filter((stop) => !removedStops.some((old) => old.id === stop.id)),
                versions: [],
              },
            },
            $inc: { revision: 1 },
          },
          { session },
        )
        if (!result.matchedCount) fail(412, 'REVISION_CONFLICT')
        // Delete rides first so stop cleanup only unlinks rides that are being kept.
        for (const children of ['rides', 'stops'] as const) {
          const result = await payload.delete({
            collection: children,
            overrideAccess: true,
            req,
            where: {
              and: [
                { trip: { equals: trip } },
                children === 'rides'
                  ? { dayId: { equals: p.day } }
                  : { id: { in: removedStops.map((stop) => stop.id) } },
              ],
            },
          })
          if (result.errors.length) throw new Error('DAY_DELETE_FAILED')
        }
      } else {
        if (collection !== 'trips') {
          const updated = await db.trips.updateOne(
            { _id: trip, ...managerFilter, revision: t.revision },
            {
              $set: {
                planChat: {
                  ...chat,
                  stops: chat.stops.filter((stop) => stop.id !== key),
                  versions: [],
                },
              },
              $inc: { revision: 1 },
            },
            { session },
          )
          if (!updated.matchedCount) fail(412, 'REVISION_CONFLICT')
        }
        // Seed accounts whose existing free trip predates lifetime tracking.
        if (collection === 'trips' && !paidUser && !t.createdOnPaidPlan) {
          await db.users.updateOne(
            { _id: uid, freeTripsCreated: { $exists: false } },
            { $set: { freeTripsCreated: 1 } },
            { session },
          )
        }
        // Atomic compare-and-delete: stale clients cannot delete a newer entry.
        const result = virtual
          ? { deletedCount: 1 }
          : await db[collection].deleteOne(
              {
                _id: key,
                revision: record.revision,
                ...(collection === 'trips' ? { creator: uid } : { trip }),
              },
              { session },
            )
        if (!result.deletedCount) fail(412, 'REVISION_CONFLICT')
        if (collection === 'trips') await deleteTripChildren(trip, req)
        else if (collection === 'stops') await unlinkStopRides(key, req)
      }
      if (started) await commitTransaction(req)
    } catch (error) {
      if (started) await killTransaction(req)
      throw error
    }
    return new Response(null, { status: 204 })
  }
  const versionList = () => chat.versions.map(({ snapshot: _snapshot, ...version }) => version)
  if (action === 'planVersions') return json({ revision: t.revision, versions: versionList() })
  if (action === 'planChat' || action === 'planRollback') {
    if (!canManage) fail(403, 'EDITOR_REQUIRED')
    const revision = expected()
    if (revision !== t.revision) fail(412, 'REVISION_CONFLICT')
    // Reserve additional history capacity for restores after the chat-edit limit.
    if (action === 'planChat' && chat.versions.length >= 40) fail(409, 'PLAN_VERSION_LIMIT')
    // Free accounts have a lifetime allowance of AI prompts. The atomic
    // reservation keeps concurrent requests from splitting the last slot, and a
    // failed attempt releases it, mirroring the free-trip allowance.
    const charged = action === 'planChat' && !paidUser
    if (charged) {
      const reserved = await db.users.updateOne(
        {
          _id: uid,
          $or: [
            { freeAiPromptsUsed: { $exists: false } },
            { freeAiPromptsUsed: { $lt: FREE_AI_PROMPTS } },
          ],
        },
        { $inc: { freeAiPromptsUsed: 1 } },
      )
      if (!reserved.matchedCount) fail(402, 'FREE_PROMPT_LIMIT_REACHED')
    }
    try {
      const [{ docs: stops }, { docs: rides }] = await Promise.all([
        payload.find({
          ...opts,
          collection: 'stops',
          where: { trip: { equals: trip } },
          pagination: false,
        }),
        payload.find({
          ...opts,
          collection: 'rides',
          where: { trip: { equals: trip } },
          pagination: false,
        }),
      ])
      const current: PlanSnapshot = {
        body: data,
        stops: planStops(t, chat, stops).map((stop) => ({
          id: stop.id,
          baseRevision: stop.revision,
          revision: effectiveStop(stop).revision,
          body: s.savedStop.parse(effectiveStop(stop).body),
        })),
      }
      const ridden = new Set(
        rides.flatMap((ride) => [ride.stop && id(ride.stop), s.ride.parse(ride.body).stopId]),
      )
      const protectedStop = (stop: PlanSnapshot['stops'][number]) =>
        Boolean(stop.body.visitedAt || stop.body.mediaIds?.length || ridden.has(stop.id))
      let next: PlanSnapshot
      let message: string
      let reply: string
      if (action === 'planRollback') {
        const { versionId } = z.strictObject({ versionId: z.uuid() }).parse(input)
        const version = chat.versions.find((v) => v.id === versionId) ?? fail()
        next = structuredClone(version.snapshot)
        // Undo planner additions and replay removals through the selected version. Preserve later manual entries and activity.
        const removable = new Set<string>()
        const aiRemoved = new Set<string>()
        for (const [index, saved] of chat.versions.entries()) {
          if (!index || saved.source === 'original') continue
          const before = new Set(chat.versions[index - 1].snapshot.stops.map((s) => s.id))
          for (const stop of saved.snapshot.stops) {
            if (!before.delete(stop.id) && saved.source === 'gemini') removable.add(stop.id)
          }
          for (const key of before) {
            aiRemoved.add(key)
            if (index <= chat.versions.indexOf(version)) removable.add(key)
          }
        }
        for (const stop of next.stops) {
          const now = current.stops.find((s) => s.id === stop.id)
          if (now ? now.baseRevision !== stop.baseRevision : !aiRemoved.has(stop.id))
            fail(412, 'PLAN_ENTRIES_CHANGED')
          if (!now) delete stop.body.mediaIds
          else if (now.body.mediaIds) stop.body.mediaIds = now.body.mediaIds
          else delete stop.body.mediaIds
        }
        next.stops.push(
          ...current.stops.filter(
            (stop) =>
              !next.stops.some((old) => old.id === stop.id) &&
              (!removable.has(stop.id) || protectedStop(stop)),
          ),
        )
        next.body = {
          ...next.body,
          traveledDistanceM: data.traveledDistanceM,
          status: data.status,
          currentDayId: data.currentDayId,
        }
        message = 'Restore version ' + (chat.versions.indexOf(version) + 1)
        reply = 'Restored the saved plan. Your logged activities are preserved.'
      } else {
        message = z
          .strictObject({ message: z.string().trim().min(1).max(2000) })
          .parse(input).message
        try {
          const result = await revisePlan(
            message,
            current,
            versionList(),
            req.signal,
            current.stops.filter(protectedStop).map((stop) => stop.id),
          )
          if (!result.snapshot)
            return json({ reply: result.reply, revision: t.revision, versions: versionList() })
          next = result.snapshot
          reply = result.reply
        } catch (error) {
          if (error instanceof GeminiError) fail(error.status, 'AI_UNAVAILABLE')
          if (
            error instanceof Error &&
            ['PLAN_HISTORY_PROTECTED', 'PLAN_STOPS_PROTECTED', 'DATE_OUTSIDE_DAY'].includes(
              error.message,
            )
          )
            fail(422, 'UNSAFE_PLAN_CHANGE')
          throw error
        }
      }
      if (action === 'planRollback') {
        next.stops = next.stops.map((stop) => {
          const now = current.stops.find((s) => s.id === stop.id)
          return now && (now.body.visitedAt || ridden.has(now.id)) ? now : stop
        })
      }
      const added = next.stops.filter((stop) => !current.stops.some((old) => old.id === stop.id))
      const removed = current.stops.filter(
        (stop) => !next.stops.some((item) => item.id === stop.id),
      )
      if (removed.some(protectedStop)) fail(422, 'LOGGED_ACTIVITY_PROTECTED')
      try {
        validatePlan(
          next,
          action === 'planRollback' ? { ...current, stops: [...current.stops, ...added] } : current,
        )
      } catch {
        fail(422, 'UNSAFE_PLAN_CHANGE')
      }
      // Logged stops and ridden trails are immutable through AI and rollback.
      for (const old of current.stops) {
        if (old.body.visitedAt || ridden.has(old.id)) {
          const updated = next.stops.find((s) => s.id === old.id)
          if (JSON.stringify(updated?.body) !== JSON.stringify(old.body))
            fail(422, 'LOGGED_ACTIVITY_PROTECTED')
        }
      }
      for (const ride of rides) {
        const body = s.ride.parse(ride.body)
        const day = next.body.days.find((d) => d.id === body.dayId)
        if (!day || s.localDate(body.startedAt, day.timeZone) !== day.date)
          fail(422, 'LOGGED_ACTIVITY_PROTECTED')
      }
      const routeChanged =
        JSON.stringify([data.originPoint, data.days.map((d) => d.center)]) !==
        JSON.stringify([next.body.originPoint, next.body.days.map((d) => d.center)])
      if (routeChanged && action === 'planChat') {
        const fetched = await tryFetchDirectionsRoute(
          [next.body.originPoint, ...next.body.days.map((d) => d.center)],
          { payload, signal: req.signal },
        )
        delete next.body.route
        next.body.plannedDistanceM = fetched?.distanceM ?? 0
        if (fetched) next.body.route = fetched.route
      }
      const standalone =
        !(payload.db as MongooseAdapter).transactionOptions ||
        Boolean(chat.hiddenStops || chat.stops.some((stop) => stop.baseRevision === 0))
      if (!standalone) {
        for (const stop of added) stop.baseRevision ||= 1
      }
      next.stops = next.stops.map((stop) => ({
        ...stop,
        revision: (revision + 1) * 1000000 + stop.baseRevision,
      }))
      const versions = [...chat.versions]
      if (!versions.length || JSON.stringify(versions.at(-1)?.snapshot) !== JSON.stringify(current))
        versions.push({
          id: randomUUID(),
          createdAt: new Date().toISOString(),
          source: 'original',
          message: '',
          reply: 'Saved plan before this change',
          snapshot: current,
        })
      versions.push({
        id: randomUUID(),
        createdAt: new Date().toISOString(),
        source: action === 'planRollback' ? 'rollback' : 'gemini',
        message,
        reply,
        snapshot: next,
      })
      if (versions.length > 200 || Buffer.byteLength(JSON.stringify(versions)) > 8000000)
        fail(409, 'PLAN_VERSION_LIMIT')
      const hiddenStops = [
        ...(chat.hiddenStops ?? []).filter((old) => !next.stops.some((s) => s.id === old.id)),
        ...removed
          .filter((s) => s.baseRevision > 0)
          .map(({ id, baseRevision }) => ({ id, baseRevision })),
      ]
      const fields = {
        body: next.body,
        planChat: { stops: next.stops, versions, ...(standalone ? { hiddenStops } : {}) },
      }
      if (standalone || (!added.length && !removed.length)) {
        if (standalone && removed.length) {
          const linked = await db.rides.exists({
            trip,
            $or: [
              { stop: { $in: removed.map((s) => s.id) } },
              { 'body.stopId': { $in: removed.map((s) => s.id) } },
            ],
          })
          if (linked) fail(422, 'LOGGED_ACTIVITY_PROTECTED')
        }
        await conditional('trips', trip, revision, fields, managerFilter)
      } else {
        const started = await initTransaction(req)
        try {
          const transaction = await req.transactionID
          const session =
            transaction == null ? undefined : (payload.db as MongooseAdapter).sessions[transaction]
          if (!session) fail(503, 'TRANSACTION_REQUIRED')
          const saved = await db.trips.updateOne(
            { _id: trip, revision, ...managerFilter },
            { $set: fields, $inc: { revision: 1 } },
            { session },
          )
          if (!saved.matchedCount) fail(412, 'REVISION_CONFLICT')
          for (const stop of removed) {
            const deleted = await db.stops.deleteOne(
              { _id: stop.id, trip, revision: stop.baseRevision },
              { session },
            )
            if (!deleted.deletedCount) fail(412, 'PLAN_ENTRIES_CHANGED')
            if (
              await db.rides
                .exists({ trip, $or: [{ stop: stop.id }, { 'body.stopId': stop.id }] })
                .session(session)
            )
              fail(422, 'LOGGED_ACTIVITY_PROTECTED')
          }
          if (added.length)
            await db.stops.create(
              added.map((stop) => ({
                _id: stop.id,
                trip,
                creator: uid,
                revision: stop.baseRevision,
                ...request(randomUUID(), stop.body),
                body: stop.body,
                dayId: stop.body.dayId,
                at: stop.body.scheduledAt,
              })),
              { session, ordered: true },
            )
          if (started) await commitTransaction(req)
        } catch (error) {
          if (started) await killTransaction(req)
          throw error
        }
      }
      void maybeQueueTripEnrichment(
        req,
        trip,
        next.body.days.map((d) => d.center),
      )
      return json({
        reply,
        revision: revision + 1,
        versions: versions.map(({ snapshot: _snapshot, ...v }) => v),
      })
    } catch (error) {
      if (charged) {
        try {
          await db.users.updateOne({ _id: uid }, { $inc: { freeAiPromptsUsed: -1 } })
        } catch {
          // Releasing the slot is best-effort; the original failure wins.
        }
      }
      throw error
    }
  }
  const dayFor = (key: unknown) => data.days.find((d) => d.id === key) ?? fail(422, 'INVALID_DAY')
  const people = [id(t.creator), ...(t.members ?? []).map((m) => id(m.user))]
  if (action === 'trip') {
    const roster =
      info.myRole === 'owner'
        ? (
            await payload.find({
              req,
              collection: 'users',
              overrideAccess: true,
              depth: 0,
              limit: 51,
              where: { id: { in: people } },
              select: { name: true, email: true },
            })
          ).docs
        : []
    function member(user: string, role: string) {
      const profile = roster.find((person) => person.id === user)
      return { user, role, name: profile?.name, email: profile?.email }
    }
    const { docs } = await payload.find({
      ...opts,
      collection: 'stops',
      where: { trip: { equals: trip } },
      pagination: false,
    })
    const visits = planStops(t, chat, docs)
      .map(effectiveStop)
      .map((stop) => serializeStop(stop))
      .filter(
        (stop) => stop.kind === 'stop' && !/^(Gas · |Scenic break · |Explore )/.test(stop.name),
      )
      .sort((a, b) =>
        (a.scheduledAt ?? a.visitedAt ?? '').localeCompare(b.scheduledAt ?? b.visitedAt ?? ''),
      )
    return json({
      ...info,
      days: data.days,
      planningDays: routeDays(data).map((day, index) => {
        const first = visits.find((stop) => stop.dayId === day.id)
        return first && index > 0
          ? { ...day, label: `Day ${index + 1} to ${data.days.at(-1)?.city} via ${first.name}` }
          : day
      }),
      members: [
        member(people[0], 'owner'),
        ...(t.members ?? []).map((m) => member(id(m.user), m.role)),
      ],
    })
  }
  if (action === 'route') {
    let route = data.route ?? null
    if (!route) {
      const fetched = await tryFetchDirectionsRoute(
        [data.originPoint, ...data.days.map((d) => d.center)],
        { payload, signal: req.signal },
      )
      if (fetched) {
        route = fetched.route
        await db.trips
          ?.updateOne(
            { _id: trip, revision: t.revision, 'body.route': { $exists: false } },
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
    if (dayId !== undefined) dayFor(dayId)
    const kind = z
      .enum(['all', 'stop', 'camp', 'food', 'scenic', 'utility'])
      .parse(q.get('kind') ?? 'all')
    const query = q.get('q') ?? undefined
    const reqLimit = z.coerce
      .number()
      .int()
      .min(1)
      .max(20)
      .parse(q.get('limit') ?? 10)
    return json(
      await suggestStops({
        trip: { body: { ...data, days: routeDays(data) } },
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
    const day = dayFor(p.day)
    const trailOptions = s.trailRecommendInput.parse({
      ...((input as object) || {}),
      dayId: day.id,
    })
    return json(
      await recommendTrails({
        trip: { body: { ...data, days: routeDays(data) } },
        input: trailOptions,
        payload,
        signal: req.signal,
      }),
    )
  }
  if (['inviteLink', 'inviteEmail', 'inviteList', 'inviteRevoke'].includes(action)) {
    if (info.myRole !== 'owner') fail(403, 'OWNER_REQUIRED')
    const { guard, pending } = await readInvites()
    if (String(guard.creator) !== uid) fail(403, 'OWNER_REQUIRED')
    if (action === 'inviteList')
      return json(pending.map(({ id, role, email, expiresAt }) => ({ id, role, email, expiresAt })))
    const save = async (next: typeof pending) => {
      const result = await db.trips.updateOne(
        { _id: trip, ...guard },
        { $set: { inviteState: { version: randomUUID(), pending: next } } },
      )
      if (!result.matchedCount) fail(412, 'REVISION_CONFLICT')
    }
    if (action === 'inviteRevoke') {
      if (!pending.some((i) => i.id === p.key)) fail()
      await save(pending.filter((i) => i.id !== p.key))
      return json({ ok: true })
    }
    const site = getConfiguredPublicSiteURL()
    const roleInput = memberRole.default('viewer')
    const { role, email } =
      action === 'inviteEmail'
        ? z
            .strictObject({
              role: roleInput,
              email: z.string().trim().max(254).email().toLowerCase(),
            })
            .parse(input)
        : { ...z.strictObject({ role: roleInput }).parse(input ?? {}), email: undefined }
    if (email && (!site || !info.slug || !process.env.SMTP_HOST || !process.env.SMTP_FROM_ADDRESS))
      fail(503, 'INVITE_EMAIL_UNAVAILABLE')
    if (pending.length >= 50) fail(422, 'INVITE_LIMIT')
    const token = randomBytes(32).toString('base64url')
    const inviteId = randomUUID(),
      expiresAt = new Date(Date.now() + 14 * 86400000).toISOString()
    await save([
      ...pending,
      {
        id: inviteId,
        creator: uid,
        hash: hashToken(token),
        role,
        ...(email ? { email } : {}),
        expiresAt,
      },
    ])
    if (!email) return json({ token, slug: info.slug, tripId: trip, role, inviteId, expiresAt })
    try {
      await payload.sendEmail({
        to: email,
        ...inviteEmail(site!, data.title, info.slug!, trip, token, email, role),
      })
    } catch {
      await db.trips.updateOne(
        { _id: trip },
        {
          $pull: { 'inviteState.pending': { id: inviteId } },
          $set: { 'inviteState.version': randomUUID() },
        },
      )
      fail(502, 'INVITE_EMAIL_FAILED')
    }
    return json({ sent: true })
  }
  if (action === 'edit' || action === 'members') {
    if (action === 'members' && info.myRole !== 'owner') fail(403, 'OWNER_REQUIRED')
    if (!canManage) fail(403, 'EDITOR_REQUIRED')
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
      if (users.docs.length !== members.length) fail(422, 'INVALID_MEMBERS')
      await conditional('trips', trip, expected(), { members }, { creator: uid })
    } else {
      const patch = s.tripPatch.parse(input)
      if (patch.progressSettings && info.myRole !== 'owner') fail(403, 'OWNER_REQUIRED')
      let nextBody = s.details.parse({ ...data, ...patch })
      if (patch.originPoint && !patch.route) {
        const fetched = await tryFetchDirectionsRoute(
          [nextBody.originPoint, ...nextBody.days.map((d) => d.center)],
          { payload, signal: req.signal },
        )
        if (fetched) {
          nextBody = s.details.parse({ ...nextBody, route: fetched.route })
        } else {
          const { route: _staleRoute, ...withoutRoute } = nextBody
          nextBody = s.details.parse(withoutRoute)
        }
      }
      const fields: Record<string, unknown> = { body: nextBody }
      if (patch.progressSettings && data.progressSettings?.mode !== patch.progressSettings.mode) {
        const progressState =
          (await db.trips.findById(trip, { progressState: 1 }))?.progressState ?? {}
        const state = progressState as Record<string, unknown>
        fields.progressState = {
          ...state,
          deviceId: null,
          sequence: 0,
          clientIds: [],
        }
      }
      await conditional('trips', trip, expected(), fields, managerFilter)
      void maybeQueueTripEnrichment(
        req,
        trip,
        nextBody.days.map((d) => d.center),
      )
    }
    return json(await summary(await payload.findByID({ ...opts, collection: 'trips', id: trip })))
  }
  const scope: Where = { trip: { equals: trip } }
  if (action === 'briefing') {
    // Readable by viewers too: the briefing is informational and contains no journal data.
    const day = dayFor(p.day)
    return json(await buildDayBriefing({ day, payload, signal: req.signal }))
  }
  if (action === 'day' || action === 'log') {
    const day = action === 'day' ? dayFor(p.day) : null
    const where: Where = scope
    const [{ docs: stops }, { docs: rides }] = await Promise.all([
      payload.find({ ...opts, collection: 'stops', where, pagination: false, sort: ['at', 'id'] }),
      payload.find({ ...opts, collection: 'rides', where, pagination: false }),
    ])
    const done = new Set(rides.map((r) => r.stop && id(r.stop)))
    const timeline = planStops(t, chat, stops)
      .map(effectiveStop)
      .filter((d) => !day || d.dayId === day.id)
      .map((d) => serializeStop(d, done.has(d.id)))
    const dayTimeline = day
      ? [
          ...timeline,
          ...rides
            .filter((ride) => s.ride.parse(ride.body).dayId === day.id)
            .map((ride) => ({ ...serializeRide(ride), status: 'logged' as const })),
        ].sort((a, b) => {
          const instant = (item: {
            visitedAt?: string | null
            scheduledAt?: string
            startedAt?: string
          }) => Date.parse(item.visitedAt ?? item.scheduledAt ?? item.startedAt ?? '') || 0
          return instant(a) - instant(b) || a.id.localeCompare(b.id)
        })
      : timeline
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
    const location = timeline.find((p) => p.point)?.point ?? day.center
    const picks = await nearby(location, day.date, day.timeZone, 15, 'all').catch((error) => {
      payloadError(req, error)
      return null
    })
    return json({
      apiVersion: '1',
      trip: info,
      day: { ...day, number: data.days.indexOf(day) + 1 },
      timeline: dayTimeline,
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
      if (!canManage) fail(403, 'EDITOR_REQUIRED')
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
    const virtual = embedded(key)
    if (virtual) return effectiveStop(virtual)
    const doc = await payload.findByID({
      ...opts,
      collection: 'stops',
      id: key,
      disableErrors: true,
    })
    if (!doc || id(doc.trip) !== trip) fail()
    if (chat.hiddenStops?.some((s) => s.id === key && s.baseRevision === doc.revision)) fail()
    return effectiveStop(doc)
  }
  function validateDay(key: string, ...times: (string | undefined)[]) {
    const day = dayFor(key)
    if (times.some((at) => at && s.localDate(at, day.timeZone) !== day.date))
      fail(422, 'DATE_OUTSIDE_DAY')
  }
  // Deleting a photo removes it from the entry and deletes the file. The media
  // collection denies Customer deletes, so this is the only authorized path; the
  // ownership check is the entry that still references the file.
  async function deleteEntryMedia(collection: 'stops' | 'rides', key: string, mediaId: string) {
    let record
    if (collection === 'stops') {
      record = await existing(key)
    } else {
      record = await payload.findByID({ ...opts, collection, id: key, disableErrors: true })
      if (!record || id(record.trip) !== trip) fail()
    }
    const rawMediaIds = (record.body as { mediaIds?: unknown }).mediaIds
    const attached: string[] = Array.isArray(rawMediaIds)
      ? rawMediaIds.filter((m): m is string => typeof m === 'string')
      : []
    if (!attached.includes(mediaId)) fail(404, 'MEDIA_NOT_ATTACHED')
    const mediaIds = attached.filter((m) => m !== mediaId)
    if (collection === 'stops') {
      const overlay = chat.stops.find((stop) => stop.id === record.id && stop.revision === record.revision)
      if (overlay) {
        if (expected() !== record.revision) fail(412, 'REVISION_CONFLICT')
        const body = { ...(record.body as object), mediaIds }
        const revision = (t.revision + 1) * 1000000 + overlay.baseRevision
        const stops = chat.stops.map((stop) =>
          stop.id === record.id ? { ...stop, body, revision } : stop,
        )
        await conditional('trips', trip, t.revision, { planChat: { ...chat, stops } })
      } else {
        await conditional(
          'stops',
          record.id,
          expected(),
          { body: { ...(record.body as object), mediaIds } },
          { trip },
        )
      }
    } else {
      await conditional(
        'rides',
        record.id,
        expected(),
        { body: { ...(record.body as object), mediaIds } },
        { trip },
      )
    }
    await payload.delete({ collection: 'media', id: mediaId, overrideAccess: true, req })
    return new Response(null, { status: 204 })
  }
  if (action === 'stopMediaDelete' || action === 'rideMediaDelete') {
    const key = objectId.parse(p.key)
    const mediaId = objectId.parse(p.media)
    return deleteEntryMedia(action === 'stopMediaDelete' ? 'stops' : 'rides', key, mediaId)
  }
  if (action === 'ride') {
    const body = s.ride.parse(input)
    await validateMedia(body.mediaIds)
    validateDay(body.dayId, body.startedAt)
    const key = request(body.clientId, body)
    const result = await once('rides', key, async () => {
      const started = body.stopId && (await initTransaction(req))
      try {
        if (body.stopId) {
          // Serialize ride attachment with AI deletion of the same stop.
          const transaction = await req.transactionID
          const session =
            transaction == null ? undefined : (payload.db as MongooseAdapter).sessions[transaction]
          if (session && !embedded(body.stopId)) {
            const locked = await db.stops.updateOne(
              { _id: body.stopId, trip },
              { $currentDate: { updatedAt: true } },
              { session, timestamps: false },
            )
            if (!locked.matchedCount) fail(422, 'INVALID_TRAIL')
          }
          const linked = s.savedStop.parse((await existing(body.stopId)).body)
          if (
            linked.kind !== 'trail' ||
            linked.dayId !== body.dayId ||
            linked.discoveryId !== body.discoveryId
          )
            fail(422, 'INVALID_TRAIL')
        } else if (body.discoveryId && (await discovery(body.discoveryId)).kind !== 'trail')
          fail(422, 'INVALID_TRAIL')
        const ride = await payload.create({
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
        if (started) await commitTransaction(req)
        return ride
      } catch (error) {
        if (started) await killTransaction(req)
        throw error
      }
    })
    return json(serializeRide(result), 201)
  }
  if (action === 'rideEdit') {
    const rideId = objectId.parse(p.key)
    const old = await payload.findByID({
      ...opts,
      collection: 'rides',
      id: rideId,
      disableErrors: true,
    })
    if (!old || id(old.trip) !== trip) fail()
    const patch = s.ridePatch.parse(input)
    await validateMedia(patch.mediaIds)
    const body = { ...(old.body as Record<string, unknown>), ...patch }
    const entry = s.ride.parse(body)
    await conditional('rides', rideId, expected(), { body: entry }, { trip })
    const saved = await payload.findByID({ ...opts, collection: 'rides', id: rideId })
    return json(serializeRide(saved))
  }
  if (action === 'stopEdit') {
    const old = await existing(objectId.parse(p.key))
    const body = { ...(old.body as object), ...s.stopPatch.parse(input) }
    const entry = s.savedStop.parse(body)
    await validateMedia(entry.mediaIds)
    validateDay(entry.dayId, entry.scheduledAt, entry.visitedAt)
    if (entry.dayId !== old.dayId && entry.kind === 'trail') fail(422, 'TRAIL_DAY_FIXED')
    const overlay = chat.stops.find((stop) => stop.id === old.id && stop.revision === old.revision)
    if (overlay) {
      if (expected() !== old.revision) fail(412, 'REVISION_CONFLICT')
      const revision = (t.revision + 1) * 1000000 + overlay.baseRevision
      const stops = chat.stops.map((stop) =>
        stop.id === old.id ? { ...stop, body: entry, revision } : stop,
      )
      await conditional('trips', trip, t.revision, { planChat: { ...chat, stops } })
      return json(serializeStop({ ...old, body: entry, dayId: entry.dayId, revision }))
    }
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
  await validateMedia(entry.mediaIds)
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
  ['get', '/demo', 'demo'],
  ['get', '/me', 'me'],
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
  ['post', base + '/progress', 'progress'],
  ['delete', base, 'tripDelete'],
  ['put', base + '/members', 'members'],
  ['get', base + '/invites', 'inviteList'],
  ['delete', base + '/invites/:key', 'inviteRevoke'],
  ['post', base + '/invite-link', 'inviteLink'],
  ['post', base + '/invite-email', 'inviteEmail'],
  ['post', '/trips/:trip/invite-redeem', 'inviteRedeem'],
  ['get', base + '/route', 'route'],
  ['get', base + '/plan/versions', 'planVersions'],
  ['post', base + '/plan/chat', 'planChat'],
  ['post', base + '/plan/rollback', 'planRollback'],
  ['get', base + '/days/:day', 'day'],
  ['delete', base + '/days/:day', 'dayDelete'],
  ['get', base + '/logbook', 'log'],
  ['post', base + '/rides', 'ride'],
  ['patch', base + '/rides/:key', 'rideEdit'],
  ['delete', base + '/rides/:key', 'rideDelete'],
  ['delete', base + '/rides/:key/media/:media', 'rideMediaDelete'],
  ['post', base + '/stops', 'stop'],
  ['patch', base + '/stops/:key', 'stopEdit'],
  ['delete', base + '/stops/:key', 'stopDelete'],
  ['delete', base + '/stops/:key/media/:media', 'stopMediaDelete'],
  ['get', base + '/suggest-stops', 'suggestStops'],
  ['post', base + '/days/:day/suggest-trails', 'suggestTrails'],
  ['get', base + '/days/:day/briefing', 'briefing'],
  ['post', base + '/fuel-stops', 'fuelStops'],
  ['get', '/jellyfin/now-playing', 'jellyfinNowPlaying'],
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
    { type: error instanceof Error ? error.name : 'unknown', err: error },
    'Mobile operation failed',
  )
}
