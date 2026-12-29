// Portable fetch client. Only type imports, no server dependencies in the native bundle.
import type { infer as Infer } from 'zod'
import type * as S from './schema'
import type { PlanVersion } from './planChat'
import type { DemoSnapshot } from './demoTrip'
import type { UserEntitlements } from './pricing'
import type { WanderwheelBillingProducts } from './revenuecat'
export type InviteRole = 'viewer' | 'editor'
export type PendingInvite = { id: string; role: InviteRole; email?: string; expiresAt: string }
export type TripMember = {
  user: string
  role: Summary['myRole']
  name?: string | null
  email?: string | null
}
export function changeMembership(members: TripMember[], user: string, role?: InviteRole) {
  return members.flatMap((m) => {
    if (m.role === 'owner') return []
    if (m.user === user) return role ? [{ user, role }] : []
    return [{ user: m.user, role: m.role }]
  })
}
type Trip = Infer<typeof S.details>
type Summary = Omit<Trip, 'days' | 'route'> & {
  id: string
  slug?: string | null
  revision: number
  myRole: 'owner' | 'editor' | 'viewer'
  dayCount: number
  startDate: string
  endDate: string
  destination: string
}
type Entry = Infer<typeof S.savedStop> & {
  id: string
  revision: number
  status: 'logged' | 'planned'
}
type Card = {
  id: string
  name: string
  kind: Entry['kind'] | 'utility'
  point: [number, number]
  distanceM?: number | null
  startsAt?: string | null
}
type Page<T> = { docs: T[]; page: number; limit: number; totalDocs: number; hasNextPage: boolean }
type Ride = Infer<typeof S.ride> & { id: string; revision: number; kind: 'ride' }
export class MobileError extends Error {
  constructor(
    public status: number,
    public code: string,
  ) {
    super(code)
  }
}
export type MobileSession = {
  id: string
  email: string
  name?: string | null
  roleNames: string[]
  capabilities: Record<string, boolean>
  revenuecatId?: string
  billingProducts?: WanderwheelBillingProducts
  entitlements?: UserEntitlements
  isPro?: boolean
  freeLimits?: { trips: number; aiPrompts: number }
}
export function wanderwheel(
  origin: string,
  token?: () => Promise<string>,
  onUnauthorized?: () => void,
) {
  const normalizedOrigin = origin.replace(/\/$/, '')
  async function request<T>(
    path: string,
    method = 'GET',
    body?: unknown,
    revision?: number,
    signal?: AbortSignal,
  ): Promise<T> {
    const res = await fetch(normalizedOrigin + '/api/mobile/v1' + path, {
      method,
      signal,
      credentials: token ? 'omit' : 'same-origin',
      headers: {
        ...(token ? { Authorization: 'JWT ' + (await token()) } : {}),
        'Content-Type': 'application/json',
        ...(revision ? { 'If-Match': '"' + revision + '"' } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    const data = res.status === 204 ? undefined : await res.json().catch(() => null)
    if (!res.ok) {
      if (res.status === 401 && onUnauthorized) onUnauthorized()
      throw new MobileError(res.status, data?.error?.code ?? 'REQUEST_FAILED')
    }
    return data
  }
  function parseRootError(data: unknown): string {
    if (!data || typeof data !== 'object') return 'REQUEST_FAILED'
    const record = data as {
      errors?: Array<{ message?: string }>
      error?: string | { code?: string }
      message?: string
    }
    if (record.errors?.[0]?.message) return String(record.errors[0].message)
    if (typeof record.error === 'string') return record.error
    if (record.error?.code) return String(record.error.code)
    if (record.message) return String(record.message)
    return 'REQUEST_FAILED'
  }
  async function rootRequest<T>(path: string, body: unknown, signal?: AbortSignal): Promise<T> {
    const res = await fetch(normalizedOrigin + path, {
      method: 'POST',
      signal,
      credentials: token ? 'omit' : 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
    const data = await res.json().catch(() => null)
    if (!res.ok) throw new MobileError(res.status, parseRootError(data))
    return data as T
  }
  async function rootDeleteRequest<T>(
    path: string,
    body: unknown,
    signal?: AbortSignal,
  ): Promise<T> {
    const res = await fetch(normalizedOrigin + path, {
      method: 'DELETE',
      signal,
      credentials: token ? 'omit' : 'same-origin',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: 'JWT ' + (await token()) } : {}),
      },
      body: JSON.stringify(body),
    })
    const data = await res.json().catch(() => null)
    if (!res.ok) throw new MobileError(res.status, parseRootError(data))
    return data as T
  }
  async function uploadMedia(
    file: Blob | { uri: string; name: string; type: string },
    filename = 'journal-upload',
  ) {
    const form = new FormData()
    if ('uri' in file) {
      // React Native accepts URI descriptors and ignores the browser filename argument.
      form.append('file', file as unknown as Blob)
    } else {
      form.append('file', file, filename)
    }
    const res = await fetch(normalizedOrigin + '/api/media', {
      method: 'POST',
      credentials: token ? 'omit' : 'same-origin',
      headers: token ? { Authorization: 'JWT ' + (await token()) } : undefined,
      body: form,
    })
    const data = await res.json()
    if (!res.ok) throw new MobileError(res.status, data?.errors?.[0]?.message ?? 'UPLOAD_FAILED')
    return data.doc as { id: string; url?: string; filename?: string; mimeType?: string }
  }
  const segment = encodeURIComponent
  return {
    uploadMedia,
    config: () => request<{ apiVersion: string; capabilities: Record<string, boolean> }>('/config'),
    demo: (signal?: AbortSignal) =>
      request<DemoSnapshot | null>('/demo', 'GET', undefined, undefined, signal),
    me: () => request<MobileSession>('/me'),
    jellyfinNowPlaying: (signal?: AbortSignal) =>
      request<{
        nowPlaying: {
          title: string
          artist?: string
          album?: string
          albumArtist?: string
          year?: number
          serverLabel: string
          client?: string
          source: 'jellyfin'
        } | null
      }>('/jellyfin/now-playing', 'GET', undefined, undefined, signal),
    registerFree: (
      email: string,
      password: string,
      options?: { name?: string; signal?: AbortSignal },
    ) => {
      const trimmedEmail = email.trim().toLowerCase()
      const body: {
        plan: 'follower'
        email: string
        password: string
        name?: string
      } = { plan: 'follower', email: trimmedEmail, password }
      const name = options?.name?.trim()
      if (name) body.name = name
      return rootRequest<{ email: string }>('/api/wanderwheel/account', body, options?.signal)
    },
    deleteAccount: (password: string, signal?: AbortSignal) =>
      rootDeleteRequest<{ ok: true }>('/api/wanderwheel/account', { password }, signal),
    login: (email: string, password: string, signal?: AbortSignal) =>
      rootRequest<{ token: string; user: { id: string; email: string; name?: string | null } }>(
        '/api/users/login',
        { email, password },
        signal,
      ),
    forgotPassword: (email: string, signal?: AbortSignal) =>
      rootRequest<{ message?: string }>('/api/users/forgot-password', { email }, signal),
    geocode: (query: string, signal?: AbortSignal) =>
      request<{ results: S.PlaceMatch[] }>(
        '/geocode?' + new URLSearchParams({ query }),
        'GET',
        undefined,
        undefined,
        signal,
      ),
    directions: (points: [number, number][], signal?: AbortSignal) =>
      request<{ route: NonNullable<Trip['route']>; distanceM: number; durationS: number }>(
        '/directions',
        'POST',
        { points },
        undefined,
        signal,
      ),
    suggestRoute: (body: Infer<typeof S.routeSuggestInput>, signal?: AbortSignal) =>
      request<{
        title: string
        origin: string
        originPoint: [number, number]
        days: Trip['days']
        route: NonNullable<Trip['route']>
        plannedDistanceM: number
        durationS: number
        rationale: string
      }>('/routes/suggest', 'POST', body, undefined, signal),
    placeDetails: (placeId: string, signal?: AbortSignal) =>
      request<{
        placeId: string
        name: string
        address?: string
        point: [number, number]
        types?: string[]
        rating?: number
        websiteUri?: string
        editorialSummary?: string
      }>('/places/' + segment(placeId), 'GET', undefined, undefined, signal),
    trips: (page = 1) => request<Page<Summary> & { followerId?: string }>('/trips?page=' + page),
    redeemInvite: (tripId: string, token: string) =>
      request<{ ok: true; tripId: string; slug?: string | null; role: Summary['myRole'] }>(
        '/trips/' + segment(tripId) + '/invite-redeem',
        'POST',
        { token },
      ),
    create: (body: Infer<typeof S.tripCreate>) => request<Summary>('/trips', 'POST', body),
    nearby: (lng: number, lat: number, date: string, timeZone: string, kind = 'all', page = 1) =>
      request<Page<Card>>(
        '/nearby?' +
          new URLSearchParams({
            lng: String(lng),
            lat: String(lat),
            date,
            timeZone,
            kind,
            page: String(page),
          }),
      ),
    discovery: (id: string) =>
      request<
        Card & {
          route?: Trip['route'] | null
          summary?: string | null
          profile?: number[][] | null
        }
      >('/discoveries/' + segment(id)),
    trip: (id: string) => {
      const path = '/trips/' + segment(id)
      return {
        read: () =>
          request<
            Summary &
              Pick<Trip, 'days'> & {
                planningDays?: Array<Trip['days'][number] & { label?: string }>
                members: TripMember[]
              }
          >(path),
        route: () =>
          request<Summary & { waypoints: [number, number][]; route: Trip['route'] | null }>(
            path + '/route',
          ),
        edit: (body: Infer<typeof S.tripPatch>, rev: number) =>
          request<Summary>(path, 'PATCH', body, rev),
        delete: (rev: number) => request<void>(path, 'DELETE', undefined, rev),
        deleteDay: (key: string, rev: number) =>
          request<void>(path + '/days/' + segment(key), 'DELETE', undefined, rev),
        deleteStop: (key: string, rev: number) =>
          request<void>(path + '/stops/' + segment(key), 'DELETE', undefined, rev),
        deleteStopMedia: (key: string, mediaId: string, rev: number) =>
          request<void>(
            path + '/stops/' + segment(key) + '/media/' + segment(mediaId),
            'DELETE',
            undefined,
            rev,
          ),
        deleteRide: (key: string, rev: number) =>
          request<void>(path + '/rides/' + segment(key), 'DELETE', undefined, rev),
        deleteRideMedia: (key: string, mediaId: string, rev: number) =>
          request<void>(
            path + '/rides/' + segment(key) + '/media/' + segment(mediaId),
            'DELETE',
            undefined,
            rev,
          ),
        planVersions: () =>
          request<{ revision: number; versions: PlanVersion[] }>(path + '/plan/versions'),
        chat: (message: string, revision: number) =>
          request<{ reply: string; revision: number; versions: PlanVersion[] }>(
            path + '/plan/chat',
            'POST',
            { message },
            revision,
          ),
        rollback: (versionId: string, revision: number) =>
          request<{ reply: string; revision: number; versions: PlanVersion[] }>(
            path + '/plan/rollback',
            'POST',
            { versionId },
            revision,
          ),
        members: (body: Infer<typeof S.members>, rev: number) =>
          request<Summary>(path + '/members', 'PUT', body, rev),
        invites: () => request<PendingInvite[]>(path + '/invites'),
        revokeInvite: (id: string) =>
          request<{ ok: true }>(path + '/invites/' + segment(id), 'DELETE'),
        inviteLink: (role: InviteRole = 'viewer') =>
          request<{
            token: string
            slug?: string | null
            tripId: string
            role: InviteRole
            inviteId: string
            expiresAt: string
          }>(path + '/invite-link', 'POST', { role }),
        sendInvite: (email: string, role: InviteRole = 'viewer') =>
          request<{ sent: true }>(path + '/invite-email', 'POST', { email, role }),
        day: (key: string) =>
          request<{
            trip: Summary
            day: Trip['days'][number] & { number: number }
            timeline: (Entry | (Ride & { status: 'logged' }))[]
            nearby: Card[]
            nearbyStatus: 'ok' | 'unavailable'
          }>(path + '/days/' + segment(key)),
        stop: (body: Infer<typeof S.stopCreate>) => request<Entry>(path + '/stops', 'POST', body),
        editStop: (key: string, body: Infer<typeof S.stopPatch>, rev: number) =>
          request<Entry>(path + '/stops/' + segment(key), 'PATCH', body, rev),
        ride: (body: Infer<typeof S.ride>) => request<Ride>(path + '/rides', 'POST', body),
        editRide: (key: string, body: Infer<typeof S.ridePatch>, rev: number) =>
          request<Ride>(path + '/rides/' + segment(key), 'PATCH', body, rev),
        logbook: (page = 1) =>
          request<Page<Ride | Entry> & { rideCount: number; totalRideDistanceM: number }>(
            path + '/logbook?page=' + page,
          ),
        fuelStops: (body?: Infer<typeof S.fuelStopsInput>, signal?: AbortSignal) =>
          request<{
            totalDistanceM: number
            targets: Array<{
              targetIndex: number
              targetDistanceM: number
              projectedTankFraction: number
              targetPoint: [number, number]
              stations: Array<{
                placeId: string
                name: string
                address?: string
                point: [number, number]
                distanceFromTargetM: number
                source?: 'google_places' | 'nrel'
                connectors?: Array<'NACS' | 'CCS' | 'CHAdeMO' | 'J1772'>
              }>
            }>
          }>(path + '/fuel-stops', 'POST', body || {}, undefined, signal),
        briefing: (dayId: string, signal?: AbortSignal) =>
          request<{
            dayId: string
            date: string
            city: string
            region: string
            weather: {
              date: string
              weatherCode: number
              bucket: 'clear' | 'cloudy' | 'fog' | 'drizzle' | 'rain' | 'snow' | 'storm'
              description: string
              tempMaxC?: number
              tempMinC?: number
              precipProbabilityPct?: number
              windMaxKmh?: number
            } | null
            headline: string
            summary: string
            backups: Array<{ discoveryId?: string; name: string; kind: string; reason?: string }>
            aiGenerated: boolean
          }>(path + '/days/' + segment(dayId) + '/briefing', 'GET', undefined, undefined, signal),
        suggestStops: (
          params?: { dayId?: string; kind?: string; q?: string; limit?: number },
          signal?: AbortSignal,
        ) =>
          request<{
            dayId: string
            center: [number, number]
            suggestions: Array<{
              source: 'catalog' | 'google_places'
              discoveryId?: string
              placeId?: string
              name: string
              kind: string
              point: [number, number]
              summary?: string
              address?: string
              rating?: number
              distanceFromCenterM?: number
            }>
          }>(
            path +
              '/suggest-stops?' +
              new URLSearchParams(
                Object.entries(params || {})
                  .filter(([_, v]) => v !== undefined)
                  .map(([k, v]) => [k, String(v)]),
              ),
            'GET',
            undefined,
            undefined,
            signal,
          ),
        suggestTrails: (
          dayId: string,
          body?: Infer<typeof S.trailRecommendInput>,
          signal?: AbortSignal,
        ) =>
          request<{
            dayId: string
            center: [number, number]
            trails: Array<{
              id: string
              name: string
              difficulty?: string
              distanceM?: number
              gainM?: number
              surface?: string
              trailTags?: string[]
              point: [number, number]
              summary?: string
              distanceFromCenterM: number
              matchReason?: string
            }>
          }>(
            path + '/days/' + segment(dayId) + '/suggest-trails',
            'POST',
            body || {},
            undefined,
            signal,
          ),
        share: (body: Infer<typeof S.share>) =>
          request<{ id: string; expiresAt: string }>(path + '/shares', 'POST', body),
        shares: () =>
          request<Page<{ id: string; senderId: string; expiresAt: string }>>(path + '/shares'),
        location: (key: string) =>
          request<{
            location: [number, number] | null
            expiresAt: string
            observedAt?: string | null
          }>(path + '/shares/' + segment(key) + '/location'),
        send: (key: string, body: Infer<typeof S.sample>) =>
          request<{ observedAt: string }>(
            path + '/shares/' + segment(key) + '/location',
            'PUT',
            body,
          ),
        revoke: (key: string) => request<void>(path + '/shares/' + segment(key), 'DELETE'),
      }
    },
  }
}
