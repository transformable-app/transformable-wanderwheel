import type { ProgressSettings } from '@web/lib/wanderwheel/schema'
import { useProgressTracking } from './useProgressTracking'
import { uuid } from 'expo-modules-core'
import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import type { InviteRole, TripMember } from '@web/lib/wanderwheel/client'
import { Alert, AppState } from 'react-native'
import * as Linking from 'expo-linking'
import { createApiClient } from './api'
import { useSession } from '@/auth/AuthProvider'
import { useServer } from '@/config/ServerProvider'
import { CACHE_PREFIX, cacheKeys, cacheStorage } from '@/cache/cacheStorage'
import { isTransientError } from '@/cache/network'
import { offlineQueue } from '@/cache/offlineQueue'
import { fetchAllLogbookRides, mergeDayRides } from './mergeDayRides'
import { cities } from '@web/components/Journal/cities'
import { rebaseDemoSnapshot, type DemoDiscovery, type DemoSnapshot } from '@web/lib/wanderwheel/demoTrip'
import bundledDemoJson from '@web/lib/wanderwheel/demoSnapshot.json'
import type { TimelineItem } from '@/components/TimelineEntry'

export type MediaURL = {
  thumbnail: string
  full: string
  kind: 'image' | 'video'
  poster?: string
  durationSeconds?: number
  processingStatus?: string
  processingError?: string
}

export type PlaceMatch = {
  city: string
  region: string
  name: string
  point: [number, number]
  placeId?: string
}

export type TripDay = {
  scenery?: import('@web/lib/wanderwheel/scenery').Scenery
  id: string
  city: string
  region: string
  timeZone: string
  center: [number, number]
  date: string
  label?: string
}

type ProgressTrip = Pick<Awaited<ReturnType<ReturnType<ReturnType<typeof createApiClient>['trip']>['read']>>,
  'id' | 'revision' | 'days' | 'currentDayId' | 'status' | 'plannedDistanceM' | 'traveledDistanceM' |
  'progressSettings' | 'progressUpdatedAt' | 'arrivedDayIds'>

type CachedTripPayload = {
  progress?: ProgressTrip
  tripId: string
  title: string
  origin: [number, number]
  days: TripDay[]
  route?: [number, number][]
  currentDayId?: string | null
  revision: number
  myRole?: 'owner' | 'editor' | 'viewer'
  routeDetails?: string
}

type CachedDayPayload = {
  dayId: string
  timeline: TimelineItem[]
}

const bundledDemo = rebaseDemoSnapshot(bundledDemoJson as unknown as DemoSnapshot)
const bundledDemoDays = (bundledDemo.trip.planningDays ?? bundledDemo.trip.days) as TripDay[]
const bundledDemoIdx = Math.max(
  0,
  bundledDemoDays.findIndex((d) => d.id === bundledDemo.trip.currentDayId),
)
const bundledDemoActiveDay = bundledDemoDays[bundledDemoIdx] ?? bundledDemoDays[0]
const bundledDemoTimeline = (bundledDemo.timeline as TimelineItem[]).filter(
  (item) => !bundledDemoActiveDay || !item.dayId || item.dayId === bundledDemoActiveDay.id,
)

const sampleDays: TripDay[] = bundledDemoDays.length
  ? bundledDemoDays
  : cities.map(([city, region, tz, lng, lat], i) => ({
      id: `day-${i + 1}`,
      city,
      region,
      timeZone: `America/${tz}`,
      center: [lng, lat],
      date: `2026-06-${String(15 + i).padStart(2, '0')}`,
    }))

const sampleTimeline: TimelineItem[] = bundledDemoTimeline.length
  ? bundledDemoTimeline
  : [
  {
    id: 's1',
    name: 'The Loop',
    kind: 'stop',
    scheduledAt: '2026-06-16T15:00:00Z',
    status: 'logged',
    note: 'Coffee & morning check-in',
  },
  {
    id: 's2',
    name: 'Lakefront Trail North',
    kind: 'trail',
    scheduledAt: '2026-06-16T17:30:00Z',
    distanceM: 14806,
    status: 'planned',
  },
  {
    id: 's3',
    name: 'Jazz at Navy Pier',
    kind: 'event',
    scheduledAt: '2026-06-17T00:00:00Z',
    status: 'planned',
  },
]

export type Soundtrack = {
  title: string
  artist?: string
  album?: string
  source: 'apple_music' | 'jellyfin' | 'spotify'
}

export type StopCreateInput = {
  dayId: string
  name: string
  kind: 'event' | 'trail' | 'stop' | 'camp'
  scheduledAt?: string
  visitedAt?: string
  note?: string
  clientId: string
  discoveryId?: string
  point?: [number, number]
  mediaIds?: string[]
  soundtrack?: Soundtrack
}

export type StopPatchInput = {
  dayId?: string
  scheduledAt?: string
  visitedAt?: string
  note?: string
  mediaIds?: string[]
  soundtrack?: Soundtrack
}

export type RideCreateInput = {
  dayId: string
  name: string
  startedAt: string
  distanceM: number
  durationS: number
  source: 'manual' | 'timer'
  note?: string
  clientId: string
  stopId?: string
  discoveryId?: string
  mediaIds?: string[]
}

export type TripStatus = 'planned' | 'active' | 'completed' | 'archived'

export type TripSummary = {
  id: string
  title: string
  slug?: string | null
  status: TripStatus
  myRole: 'owner' | 'editor' | 'viewer'
}

export type TripCreateInput = {
  progressSettings?: ProgressSettings
  title: string
  origin: string
  originPoint: [number, number]
  plannedDistanceM: number
  routeDetails?: string
  days: TripDay[]
}

export type TripPatchInput = {
  progressSettings?: ProgressSettings
  title?: string
  currentDayId?: string
  traveledDistanceM?: number
  status?: TripStatus
}

export type RidePatchInput = {
  mediaIds?: string[]
  note?: string
}

type TripContextValue = {
  setRideActive: (active: boolean) => void
  progress: ProgressTrip | null
  tracking: boolean
  trackingError: string | null
  locationPermissionNeeded: boolean
  resumeProgressTracking: () => void
  tripId: string | null
  trips: TripSummary[]
  title: string
  origin: [number, number]
  days: TripDay[]
  route?: [number, number][]
  revision: number
  myRole: 'owner' | 'editor' | 'viewer' | null
  status: TripStatus
  plannedDistanceM: number
  traveledDistanceM: number
  routeDetails?: string
  dayIndex: number
  setDayIndex: (i: number) => void
  previewDay: (index: number) => Promise<TimelineItem[]>
  timeline: TimelineItem[]
  demoDiscoveries: DemoDiscovery[]
  isDemo: boolean
  isOffline: boolean
  isFromCache: boolean
  isSyncing: boolean
  lastSyncedAt: number | null
  pendingSyncCount: number
  cacheScope: string | null
  refresh: () => Promise<void>
  selectTrip: (id: string) => Promise<void>
  createTrip: (input: TripCreateInput) => Promise<void>
  updateTrip: (patch: TripPatchInput) => Promise<void>
  deleteTrip: () => Promise<void>
  members: TripMember[]
  accessClient: () => ReturnType<ReturnType<typeof createApiClient>['trip']>
  canEdit: boolean
  sendInvite: (email: string, role: InviteRole) => Promise<void>
  createInviteLink: (
    role: InviteRole,
  ) => Promise<{ token: string; slug?: string | null; tripId: string }>
  clearCache: () => Promise<void>
  createStop: (body: StopCreateInput) => Promise<void>
  updateStop: (id: string, patch: StopPatchInput, revision: number) => Promise<void>
  checkInStop: (id: string, revision: number, soundtrack?: Soundtrack) => Promise<void>
  deleteStop: (id: string, revision: number) => Promise<void>
  createRide: (body: RideCreateInput) => Promise<void>
  updateRide: (id: string, patch: RidePatchInput, revision: number) => Promise<void>
  deleteRide: (id: string, revision: number) => Promise<void>
  geocode: (query: string) => Promise<PlaceMatch[]>
  uploadMedia: (uri: string, filename: string, mimeType?: string) => Promise<string>
  getMediaURL: (id: string) => Promise<MediaURL | null>
  deleteStopMedia: (id: string, mediaId: string, revision: number) => Promise<void>
  deleteRideMedia: (id: string, mediaId: string, revision: number) => Promise<void>
}

const TripContext = createContext<TripContextValue>({
  tripId: null,
  trips: [],
  title: 'Coast to Coast',
  origin: [-75.17, 39.95],
  days: sampleDays,
  setRideActive: () => {},
  progress: null, tracking: false, trackingError: null, locationPermissionNeeded: false, resumeProgressTracking: () => {},
  revision: 1,
  myRole: null,
  status: 'planned',
  plannedDistanceM: 0,
  traveledDistanceM: 0,
  routeDetails: undefined,
  dayIndex: 1,
  setDayIndex: () => {},
  previewDay: async () => [],
  timeline: sampleTimeline,
  demoDiscoveries: [],
  isDemo: true,
  isOffline: false,
  isFromCache: false,
  isSyncing: false,
  lastSyncedAt: null,
  pendingSyncCount: 0,
  cacheScope: null,
  refresh: async () => {},
  selectTrip: async () => {},
  createTrip: async () => {},
  updateTrip: async () => {},
  deleteTrip: async () => {},
  members: [],
  canEdit: false,
  accessClient: () => {
    throw Error('No active trip')
  },
  sendInvite: async () => {},
  createInviteLink: async () => ({ token: '', tripId: '' }),
  clearCache: async () => {},
  createStop: async () => {},
  updateStop: async () => {},
  checkInStop: async () => {},
  deleteStop: async () => {},
  createRide: async () => {},
  updateRide: async () => {},
  deleteRide: async () => {},
  geocode: async () => [],
  uploadMedia: async () => '',
  getMediaURL: async () => null,
  deleteStopMedia: async () => {},
  deleteRideMedia: async () => {},
})

export function TripProvider({ children }: { children: React.ReactNode }) {
  const { session, token, isDemoMode } = useSession()
  const { origin: serverOrigin, isReachable } = useServer()

  const cacheScope =
    session && serverOrigin && !isDemoMode ? `${serverOrigin}::${session.id}` : null

  const [snapshot, setSnapshot] = useState<{ scope: string; trip: ProgressTrip } | null>(null)
  const [tripId, setTripId] = useState<string | null>(null)
  const [trips, setTrips] = useState<TripSummary[]>([])
  const [title, setTitle] = useState('Coast to Coast')
  const [origin, setOrigin] = useState<[number, number]>([-75.17, 39.95])
  const [days, setDays] = useState<TripDay[]>(sampleDays)
  const [route, setRoute] = useState<[number, number][] | undefined>(undefined)
  const [revision, setRevision] = useState(1)
  const [members, setMembers] = useState<TripMember[]>([])
  const [pendingUrl, setPendingUrl] = useState('')
  const [myRole, setMyRole] = useState<'owner' | 'editor' | 'viewer' | null>(null)
  const [status, setStatus] = useState<TripStatus>('planned')
  const [plannedDistanceM, setPlannedDistanceM] = useState(0)
  const [traveledDistanceM, setTraveledDistanceM] = useState(0)
  const [routeDetails, setRouteDetails] = useState<string | undefined>(undefined)
  const [dayIndex, setDayIndexState] = useState(1)
  const [timeline, setTimeline] = useState<TimelineItem[]>(sampleTimeline)
  const [demoDiscoveries, setDemoDiscoveries] = useState<DemoDiscovery[]>([])
  const [isDemo, setIsDemo] = useState(true)
  const [isOffline, setIsOffline] = useState(false)
  const [isFromCache, setIsFromCache] = useState(false)
  const [isSyncing, setIsSyncing] = useState(false)
  const [lastSyncedAt, setLastSyncedAt] = useState<number | null>(null)
  const [pendingSyncCount, setPendingSyncCount] = useState(0)

  const dayCacheRef = useRef<Map<string, TimelineItem[]>>(new Map())
  const demoTimelineRef = useRef<TimelineItem[] | null>(null)
  const dayIndexRef = useRef(dayIndex)
  dayIndexRef.current = dayIndex
  const tripIdRef = useRef<string | null>(tripId)
  tripIdRef.current = tripId
  const tripRidesRef = useRef<{
    tripId: string | null
    rides: TimelineItem[]
    authoritative: boolean
  }>({
    tripId: null,
    rides: [],
    authoritative: false,
  })

  const applyDemoSnapshot = useCallback((snap: DemoSnapshot) => {
    const snapDays = (snap.trip.planningDays ?? snap.trip.days) as TripDay[]
    const idx = Math.max(
      0,
      snapDays.findIndex((d) => d.id === snap.trip.currentDayId),
    )
    const activeDay = snapDays[idx] ?? snapDays[0]
    const allTimeline = snap.timeline as TimelineItem[]
    demoTimelineRef.current = allTimeline

    setTripId(null)
    setMembers([])
    setTrips([])
    setTitle(snap.trip.title)
    setOrigin(snap.trip.originPoint)
    setDays(snapDays)
    setRoute(snap.trip.route?.coordinates)
    setRevision(snap.trip.revision ?? 1)
    setMyRole('owner')
    setStatus(snap.trip.status)
    setPlannedDistanceM(snap.trip.plannedDistanceM)
    setTraveledDistanceM(snap.trip.traveledDistanceM)
    setRouteDetails(snap.trip.routeDetails)
    setDayIndexState(idx)
    setTimeline(
      activeDay
        ? allTimeline.filter((item) => !item.dayId || item.dayId === activeDay.id)
        : allTimeline,
    )
    setDemoDiscoveries(snap.discoveries ?? [])
    setIsDemo(true)
    setIsOffline(false)
    setIsFromCache(false)
    setLastSyncedAt(null)
    dayCacheRef.current.clear()
    tripRidesRef.current = { tripId: null, rides: [], authoritative: false }
  }, [])

  const resetDemo = useCallback(() => {
    applyDemoSnapshot(bundledDemo)
  }, [applyDemoSnapshot])

  // Track offline status from ServerProvider reachability
  useEffect(() => {
    if (!isReachable && session && !isDemoMode) {
      setIsOffline(true)
    }
  }, [isReachable, session, isDemoMode])

  // Subscribe to offline queue count
  useEffect(() => {
    if (!cacheScope) {
      setPendingSyncCount(0)
      return
    }
    void offlineQueue.getAll(cacheScope).then((items) => setPendingSyncCount(items.length))
    return offlineQueue.subscribe((scope, count) => {
      if (scope === cacheScope) setPendingSyncCount(count)
    })
  }, [cacheScope])

  // Hydrate immediately from AsyncStorage cache before network sync
  useEffect(() => {
    if (!cacheScope) return
    let cancelled = false
    void cacheStorage.get<CachedTripPayload>(cacheKeys.trip(cacheScope)).then(async (entry) => {
      if (cancelled || !entry?.value || tripIdRef.current) return
      const cached = entry.value
      if (cached.progress) {
        setSnapshot({scope: cacheScope, trip: cached.progress})
        setStatus(cached.progress.status)
        setPlannedDistanceM(cached.progress.plannedDistanceM)
        setTraveledDistanceM(cached.progress.traveledDistanceM)
      }
      setTripId(cached.tripId)
      setTitle(cached.title)
      setOrigin(cached.origin)
      setDays(cached.days)
      setRoute(cached.route)
      setRevision(cached.revision ?? 1)
      setMyRole(cached.myRole ?? null)
      setRouteDetails(cached.routeDetails)
      const idx = Math.max(
        0,
        cached.days.findIndex((d) => d.id === cached.currentDayId),
      )
      setDayIndexState(idx)
      setIsDemo(false)
      setIsFromCache(true)
      setLastSyncedAt(entry.updatedAt)

      const activeDay = cached.days[idx]
      if (activeDay) {
        const dayEntry = await cacheStorage.get<CachedDayPayload>(
          cacheKeys.day(cacheScope, cached.tripId, activeDay.id),
        )
        if (!cancelled && dayEntry?.value && dayIndexRef.current === idx) {
          dayCacheRef.current.set(activeDay.id, dayEntry.value.timeline)
          setTimeline(dayEntry.value.timeline)
        }
      }
    })
    return () => {
      cancelled = true
    }
  }, [cacheScope])

  const flushPendingQueue = useCallback(
    async (scope: string, client: ReturnType<typeof createApiClient>) => {
      let fallbackShareId: string | null = null
      await offlineQueue.flush(scope, async (item) => {
        if (item.kind === 'location_sample') {
          let shareId = item.shareId ?? fallbackShareId
          if (!shareId) {
            const created = await client
              .trip(item.tripId)
              .share({ recipients: [], durationMinutes: 240 })
            shareId = created.id
            fallbackShareId = shareId
          }
          await client.trip(item.tripId).send(shareId, item.payload)
        } else if (item.kind === 'stop_checkin') {
          await client.trip(item.tripId).editStop(item.stopId, item.payload, item.revision)
        } else if (item.kind === 'stop_create') {
          await client.trip(item.tripId).stop(item.payload as unknown as StopCreateInput)
        }
      })
    },
    [],
  )

  const prefetchOtherDays = useCallback(
    async (
      scope: string,
      id: string,
      allDays: TripDay[],
      activeDayId: string,
      client: ReturnType<typeof createApiClient>,
      rides: TimelineItem[],
      ridesAreAuthoritative: boolean,
      isCurrentTrip: () => boolean,
    ) => {
      const others = allDays.filter((d) => d.id !== activeDayId)
      const BATCH_SIZE = 3
      for (let i = 0; i < others.length; i += BATCH_SIZE) {
        const batch = others.slice(i, i + BATCH_SIZE)
        await Promise.all(
          batch.map(async (day) => {
            try {
              const res = await client.trip(id).day(day.id)
              if (!isCurrentTrip()) return
              const items = mergeDayRides(
                day.id,
                res.timeline as TimelineItem[],
                ridesAreAuthoritative
                  ? rides
                  : [...(dayCacheRef.current.get(day.id) ?? []).filter((item) => item.kind === 'ride'), ...rides],
                ridesAreAuthoritative,
              )
              dayCacheRef.current.set(day.id, items)
              await cacheStorage.set<CachedDayPayload>(cacheKeys.day(scope, id, day.id), {
                dayId: day.id,
                timeline: items,
              })
            } catch {
              // Best-effort background prefetch
            }
          }),
        )
      }
    },
    [],
  )

  const refresh = useCallback(async () => {
    if (!session || !token || !serverOrigin || isDemoMode || !cacheScope) {
      if (serverOrigin) {
        const demoCacheKey = `${CACHE_PREFIX}demo:${serverOrigin}`
        const cached = await cacheStorage.get<DemoSnapshot>(demoCacheKey).catch(() => null)
        if (cached?.value) {
          applyDemoSnapshot(cached.value)
        }
        try {
          const snap = await createApiClient(serverOrigin).demo()
          if (snap) {
            await cacheStorage.set(demoCacheKey, snap).catch(() => {})
            applyDemoSnapshot(snap)
            return
          }
        } catch {
          if (cached?.value) return
        }
      }
      resetDemo()
      return
    }
    setIsSyncing(true)
    try {
      const client = createApiClient(serverOrigin, async () => token)

      // Flush any offline-queued updates first
      await flushPendingQueue(cacheScope, client).catch(() => {})

      const targetId = tripIdRef.current
      const list = await client.trips(1)
      let page = 1
      while (list.hasNextPage) {
        const more = await client.trips(++page)
        list.docs.push(...more.docs)
        list.hasNextPage = more.hasNextPage
      }
      if (targetId !== tripIdRef.current) return
      setTrips(
        list.docs.map((d) => ({
          id: d.id,
          title: d.title,
          slug: d.slug,
          status: d.status,
          myRole: d.myRole,
        })),
      )
      const first =
        (targetId ? list.docs.find((d) => d.id === targetId) : undefined) ?? list.docs[0]
      if (!first) {
        // Preview the sample journal without switching the signed-in account to demo mode.
        resetDemo()
        setMyRole(null)
        setIsDemo(false)
        await cacheStorage.remove(cacheKeys.trip(cacheScope)).catch(() => {})
        setIsOffline(false)
        setIsFromCache(false)
        return
      }
      const full = await client.trip(first.id).read()
      const fullDays = (full.planningDays ?? full.days) as TripDay[]
      const idx = Math.max(
        0,
        fullDays.findIndex((d) => d.id === full.currentDayId),
      )
      const activeDay = fullDays[idx]
      const [dayRes, routeRes, logbookResult] = await Promise.all([
        activeDay ? client.trip(first.id).day(activeDay.id) : Promise.resolve(null),
        client.trip(first.id).route().catch(() => null),
        fetchAllLogbookRides((logbookPage) => client.trip(first.id).logbook(logbookPage))
          .then((rides) => ({
            rides: rides.map((ride) => ({ ...ride, status: 'logged' })),
            ok: true as const,
          }))
          .catch(() => ({ rides: [] as TimelineItem[], ok: false as const })),
      ])
      if (tripIdRef.current !== targetId) return
      if (first.id !== targetId) dayCacheRef.current.clear()
      const cachedActiveTimeline = dayCacheRef.current.get(activeDay?.id ?? '') ?? []
      const previousRides = tripRidesRef.current.tripId === first.id ? tripRidesRef.current : null
      const tripRides = logbookResult.ok ? logbookResult.rides : previousRides?.rides ?? []
      const ridesAreAuthoritative = logbookResult.ok || previousRides?.authoritative === true
      if (logbookResult.ok || !previousRides) {
        tripRidesRef.current = {
          tripId: first.id,
          rides: tripRides,
          authoritative: logbookResult.ok,
        }
      }
      const activeTimeline = activeDay
        ? mergeDayRides(
            activeDay.id,
            (dayRes?.timeline ?? []) as TimelineItem[],
            ridesAreAuthoritative
              ? tripRides
              : [...cachedActiveTimeline.filter((item) => item.kind === 'ride'), ...tripRides],
            ridesAreAuthoritative,
          )
        : []
      const nextRoute = routeRes?.route?.coordinates

      if (tripIdRef.current !== targetId) return
      const progress: ProgressTrip = {
        id: first.id, revision: full.revision, days: fullDays, currentDayId: full.currentDayId,
        status: full.status, plannedDistanceM: full.plannedDistanceM, traveledDistanceM: full.traveledDistanceM,
        progressSettings: full.progressSettings, arrivedDayIds: full.arrivedDayIds, progressUpdatedAt: full.progressUpdatedAt,
      }
      setSnapshot({scope: cacheScope, trip: progress})
      setMembers(full.members)
      setTripId(first.id)
      setTitle(full.title)
      setOrigin(full.originPoint)
      setDays(fullDays)
      setRoute(nextRoute)
      setRevision(full.revision)
      setMyRole(full.myRole)
      setStatus(full.status)
      setPlannedDistanceM(full.plannedDistanceM)
      setTraveledDistanceM(full.traveledDistanceM)
      setRouteDetails(full.routeDetails)
      setDayIndexState(idx)
      setTimeline(activeTimeline)
      setIsDemo(false)
      setIsOffline(false)
      setIsFromCache(false)
      setLastSyncedAt(Date.now())

      await cacheStorage.set<CachedTripPayload>(cacheKeys.trip(cacheScope), {
        progress,
        tripId: first.id,
        title: full.title,
        origin: full.originPoint,
        days: fullDays,
        route: nextRoute,
        currentDayId: full.currentDayId,
        revision: full.revision,
        myRole: full.myRole,
        routeDetails: full.routeDetails,
      })

      if (activeDay) {
        dayCacheRef.current.set(activeDay.id, activeTimeline)
        await cacheStorage.set<CachedDayPayload>(
          cacheKeys.day(cacheScope, first.id, activeDay.id),
          { dayId: activeDay.id, timeline: activeTimeline },
        )
        const expectedTripId = first.id
        void prefetchOtherDays(
          cacheScope,
          first.id,
          fullDays,
          activeDay.id,
          client,
          tripRides,
          ridesAreAuthoritative,
          () => tripIdRef.current === expectedTripId,
        )
      }
    } catch (err) {
      if (isTransientError(err)) {
        setIsOffline(true)
        setIsFromCache(true)
      }
    } finally {
      setIsSyncing(false)
    }
  }, [
    session,
    token,
    serverOrigin,
    isDemoMode,
    cacheScope,
    applyDemoSnapshot,
    resetDemo,
    flushPendingQueue,
    prefetchOtherDays,
  ])

  // Itinerary can inspect another day without switching the active journal or tracking day.
  const previewDay = useCallback(async (index: number): Promise<TimelineItem[]> => {
    const day = days[index]
    if (!day) return []
    if (isDemo) {
      return demoTimelineRef.current?.filter((item) => !item.dayId || item.dayId === day.id)
        ?? (index === 1 ? sampleTimeline : [])
    }
    if (!tripId || !cacheScope) return []
    const prefetched = dayCacheRef.current.get(day.id)
    if (prefetched) return prefetched
    if (serverOrigin && token) {
      try {
        const client = createApiClient(serverOrigin, async () => token)
        const result = await client.trip(tripId).day(day.id)
        return result.timeline as TimelineItem[]
      } catch (error) {
        if (!isTransientError(error)) throw error
      }
    }
    const cached = await cacheStorage.get<CachedDayPayload>(cacheKeys.day(cacheScope, tripId, day.id))
    return cached?.value.timeline ?? []
  }, [days, isDemo, tripId, cacheScope, serverOrigin, token])

  const setDayIndex = useCallback(
    (nextIndex: number) => {
      setDayIndexState(nextIndex)
      if (isDemo || !tripId) {
        if (demoTimelineRef.current) {
          const targetDay = days[nextIndex]
          setTimeline(
            targetDay
              ? demoTimelineRef.current.filter(
                  (item) => !item.dayId || item.dayId === targetDay.id,
                )
              : demoTimelineRef.current,
          )
        } else {
          setTimeline(nextIndex === 1 ? sampleTimeline : [])
        }
        return
      }
      if (!cacheScope || !tripId) return
      const targetDay = days[nextIndex]
      if (!targetDay) return

      // 1. Immediately serve from in-memory or AsyncStorage cache
      const inMemory = dayCacheRef.current.get(targetDay.id)
      if (inMemory) {
        setTimeline(inMemory)
      } else {
        setTimeline([])
        void cacheStorage
          .get<CachedDayPayload>(cacheKeys.day(cacheScope, tripId, targetDay.id))
          .then(async (entry) => {
            if (entry?.value && tripIdRef.current === tripId && dayIndexRef.current === nextIndex) {
              const items = mergeDayRides(
                targetDay.id,
                entry.value.timeline,
                tripRidesRef.current.tripId === tripId ? tripRidesRef.current.rides : [],
                tripRidesRef.current.tripId === tripId && tripRidesRef.current.authoritative,
              )
              dayCacheRef.current.set(targetDay.id, items)
              setTimeline(items)
              await cacheStorage.set<CachedDayPayload>(
                cacheKeys.day(cacheScope, tripId, targetDay.id),
                { dayId: targetDay.id, timeline: items },
              )
            }
          })
      }

      // 2. Revalidate in background if signed in
      if (token && serverOrigin) {
        const client = createApiClient(serverOrigin, async () => token)
        void client
          .trip(tripId)
          .day(targetDay.id)
          .then(async (res) => {
            if (tripIdRef.current !== tripId) return
            const isAuthoritative =
              tripRidesRef.current.tripId === tripId && tripRidesRef.current.authoritative
            const items = mergeDayRides(
              targetDay.id,
              res.timeline as TimelineItem[],
              isAuthoritative
                ? tripRidesRef.current.rides
                : [
                    ...(dayCacheRef.current.get(targetDay.id) ?? []).filter((item) => item.kind === 'ride'),
                    ...(tripRidesRef.current.tripId === tripId ? tripRidesRef.current.rides : []),
                  ],
              isAuthoritative,
            )
            dayCacheRef.current.set(targetDay.id, items)
            if (dayIndexRef.current === nextIndex) {
              setTimeline(items)
            }
            setIsOffline(false)
            await cacheStorage.set<CachedDayPayload>(
              cacheKeys.day(cacheScope, tripId, targetDay.id),
              { dayId: targetDay.id, timeline: items },
            )
          })
          .catch((err) => {
            if (isTransientError(err)) {
              setIsOffline(true)
            }
          })
      }
    },
    [isDemo, cacheScope, tripId, days, token, serverOrigin],
  )

  const clearCache = useCallback(async () => {
    dayCacheRef.current.clear()
    await Promise.all([
      cacheStorage.clearPrefix(`${CACHE_PREFIX}trip:`),
      cacheStorage.clearPrefix(`${CACHE_PREFIX}day:`),
      cacheStorage.clearPrefix(`${CACHE_PREFIX}weather:`),
      cacheStorage.clearPrefix(`${CACHE_PREFIX}queue:`),
    ])
    setPendingSyncCount(0)
    setLastSyncedAt(null)
    await refresh()
  }, [refresh])

  const getClient = useCallback(() => {
    if (!serverOrigin || !token) {
      throw new Error('Sign in to save changes to your trip.')
    }
    return createApiClient(serverOrigin, async () => token)
  }, [serverOrigin, token])

  const createStop = useCallback(
    async (body: StopCreateInput) => {
      if (isDemo) {
        const entry: TimelineItem = {
          id: body.clientId || `demo-${Date.now()}`,
          dayId: body.dayId,
          name: body.name,
          kind: body.kind,
          scheduledAt: body.scheduledAt,
          visitedAt: body.visitedAt,
          note: body.note,
          point: body.point,
          mediaIds: body.mediaIds,
          status: body.visitedAt ? 'logged' : 'planned',
          revision: 1,
        }
        setTimeline((prev) => [...prev, entry])
        return
      }
      if (!tripId) throw new Error('No active trip selected.')
      await getClient().trip(tripId).stop(body)
      await refresh()
    },
    [isDemo, tripId, getClient, refresh],
  )

  const updateStop = useCallback(
    async (id: string, patch: StopPatchInput, revision: number) => {
      if (isDemo) {
        setTimeline((prev) =>
          prev.map((item) =>
            item.id === id
              ? {
                  ...item,
                  ...patch,
                  status: patch.visitedAt ? 'logged' : item.status,
                  revision: (item.revision ?? 1) + 1,
                }
              : item,
          ),
        )
        return
      }
      if (!tripId) throw new Error('No active trip selected.')
      await getClient().trip(tripId).editStop(id, patch, revision)
      await refresh()
    },
    [isDemo, tripId, getClient, refresh],
  )

  const checkInStop = useCallback(
    async (id: string, rev: number, soundtrack?: Soundtrack) => {
      const visitedAt = new Date().toISOString()
      const patch: StopPatchInput = {
        visitedAt,
        ...(soundtrack ? { soundtrack } : {}),
      }
      if (isDemo) {
        await updateStop(id, patch, rev)
        return
      }
      if (!tripId) throw new Error('No active trip selected.')
      // Optimistically mark logged in timeline
      setTimeline((prev) =>
        prev.map((item) =>
          item.id === id
            ? { ...item, visitedAt, status: 'logged', revision: (item.revision ?? rev) + 1 }
            : item,
        ),
      )
      try {
        await getClient().trip(tripId).editStop(id, patch, rev)
        await refresh()
      } catch (err) {
        if (isTransientError(err) && cacheScope) {
          await offlineQueue.enqueue(cacheScope, {
            kind: 'stop_checkin',
            tripId,
            stopId: id,
            revision: rev,
            payload: { visitedAt, ...(soundtrack ? { soundtrack } : {}) },
          })
          setIsOffline(true)
          return
        }
        throw err
      }
    },
    [isDemo, tripId, cacheScope, updateStop, getClient, refresh],
  )

  const deleteStop = useCallback(
    async (id: string, revision: number) => {
      if (isDemo) {
        setTimeline((prev) => prev.filter((item) => item.id !== id))
        return
      }
      if (!tripId) throw new Error('No active trip selected.')
      await getClient().trip(tripId).deleteStop(id, revision)
      await refresh()
    },
    [isDemo, tripId, getClient, refresh],
  )

  const createRide = useCallback(
    async (body: RideCreateInput) => {
      if (isDemo) {
        const entry: TimelineItem = {
          id: body.clientId || `demo-ride-${Date.now()}`,
          dayId: body.dayId,
          name: body.name,
          kind: 'ride',
          startedAt: body.startedAt,
          distanceM: body.distanceM,
          durationS: body.durationS,
          note: body.note,
          mediaIds: body.mediaIds,
          status: 'logged',
          revision: 1,
        }
        demoTimelineRef.current = [
          ...(demoTimelineRef.current ?? []).map((item) =>
            item.id === body.stopId ? { ...item, status: 'logged' } : item,
          ),
          entry,
        ]
        setTimeline((prev) =>
          [
            ...prev.map((item) =>
              item.id === body.stopId ? { ...item, status: 'logged' } : item,
            ),
            entry,
          ],
        )
        return
      }
      if (!tripId) throw new Error('No active trip selected.')
      await getClient().trip(tripId).ride(body)
      await refresh()
    },
    [isDemo, tripId, getClient, refresh],
  )

  const updateRide = useCallback(
    async (id: string, patch: RidePatchInput, revision: number) => {
      if (isDemo) {
        demoTimelineRef.current = (demoTimelineRef.current ?? []).map((item) =>
          item.id === id ? { ...item, ...patch, revision: (item.revision ?? 1) + 1 } : item,
        )
        setTimeline((prev) =>
          prev.map((item) =>
            item.id === id
              ? { ...item, ...patch, revision: (item.revision ?? 1) + 1 }
              : item,
          ),
        )
        return
      }
      if (!tripId) throw new Error('No active trip selected.')
      await getClient().trip(tripId).editRide(id, patch, revision)
      await refresh()
    },
    [isDemo, tripId, getClient, refresh],
  )

  const deleteRide = useCallback(
    async (id: string, revision: number) => {
      if (isDemo) {
        demoTimelineRef.current = (demoTimelineRef.current ?? []).filter((item) => item.id !== id)
        setTimeline((prev) => prev.filter((item) => item.id !== id))
        return
      }
      if (!tripId) throw new Error('No active trip selected.')
      await getClient().trip(tripId).deleteRide(id, revision)
      await refresh()
    },
    [isDemo, tripId, getClient, refresh],
  )

  const geocode = useCallback(
    async (query: string): Promise<PlaceMatch[]> => {
      if (isDemo || !serverOrigin || !token) return []
      const res = await getClient().geocode(query)
      return res.results.map((r) => ({
        city: r.name,
        region: r.region,
        name: r.region ? `${r.name}, ${r.region}` : r.name,
        point: [r.longitude, r.latitude],
      }))
    },
    [isDemo, serverOrigin, token, getClient],
  )

  const uploadMedia = useCallback(
    async (uri: string, filename: string, mimeType = 'image/jpeg') => {
      if (isDemo) {
        throw new Error('Media uploads require signing in.')
      }
      const doc = await getClient().uploadMedia({ uri, name: filename, type: mimeType })
      return doc.id
    },
    [isDemo, getClient],
  )

  const getMediaURL = useCallback(async (id: string): Promise<MediaURL | null> => {
    if (isDemo || !serverOrigin || !token) return null
    const base = serverOrigin.replace(/\/$/, '') + '/'
    const response = await fetch(base + 'api/media/' + encodeURIComponent(id) + '?depth=0', {
      headers: { Authorization: `JWT ${token}` },
    })
    if (!response.ok) return null
    const media: {
      url?: string
      mimeType?: string | null
      mediaKind?: 'image' | 'video' | null
      durationSeconds?: number | null
      processingStatus?: string | null
      processingError?: string | null
      sizes?: Partial<Record<'thumbnail' | 'large' | 'xlarge', { url?: string }>>
    } = await response.json()
    if (media.mediaKind === 'video' || media.mimeType?.startsWith('video/')) {
      if (!media.url) return null
      const full = new URL(media.url, base).href
      const posterUrl = media.sizes?.thumbnail?.url
      const poster = posterUrl ? new URL(posterUrl, base).href : undefined
      return {
        kind: 'video',
        full,
        thumbnail: poster ?? full,
        poster,
        durationSeconds: media.durationSeconds ?? undefined,
        processingStatus: media.processingStatus ?? undefined,
        processingError: media.processingError ?? undefined,
      }
    }
    const path = media.sizes?.xlarge?.url || media.sizes?.large?.url || media.url
    if (!path) return null
    return {
      kind: 'image',
      full: new URL(path, base).href,
      thumbnail: new URL(media.sizes?.thumbnail?.url || path, base).href,
    }
  }, [isDemo, serverOrigin, token])

  const deleteStopMedia = useCallback(
    async (id: string, mediaId: string, revision: number) => {
      if (isDemo) {
        setTimeline((prev) =>
          prev.map((item) =>
            item.id === id
              ? {
                  ...item,
                  mediaIds: (item.mediaIds ?? []).filter((m) => m !== mediaId),
                  revision: (item.revision ?? 1) + 1,
                }
              : item,
          ),
        )
        return
      }
      if (!tripId) throw new Error('No active trip selected.')
      await getClient().trip(tripId).deleteStopMedia(id, mediaId, revision)
      await refresh()
    },
    [isDemo, tripId, getClient, refresh],
  )

  const deleteRideMedia = useCallback(
    async (id: string, mediaId: string, revision: number) => {
      if (isDemo) {
        demoTimelineRef.current = (demoTimelineRef.current ?? []).map((item) =>
          item.id === id
            ? {
                ...item,
                mediaIds: (item.mediaIds ?? []).filter((m) => m !== mediaId),
                revision: (item.revision ?? 1) + 1,
              }
            : item,
        )
        setTimeline((prev) =>
          prev.map((item) =>
            item.id === id
              ? {
                  ...item,
                  mediaIds: (item.mediaIds ?? []).filter((m) => m !== mediaId),
                  revision: (item.revision ?? 1) + 1,
                }
              : item,
          ),
        )
        return
      }
      if (!tripId) throw new Error('No active trip selected.')
      await getClient().trip(tripId).deleteRideMedia(id, mediaId, revision)
      await refresh()
    },
    [isDemo, tripId, getClient, refresh],
  )

  const selectTrip = useCallback(
    async (id: string) => {
      if (isDemo) return
      tripIdRef.current = id
      setMyRole(null)
      setMembers([])
      setTripId(id)
      dayCacheRef.current.clear()
      await refresh()
    },
    [isDemo, refresh],
  )

  const createTrip = useCallback(
    async (input: TripCreateInput) => {
      if (isDemo) throw new Error('Sign in to create trips.')
      const created = await getClient().create({
        clientId: uuid.v4(),
        autoPlan: true,
        progressSettings: input.progressSettings,
        title: input.title,
        origin: input.origin,
        originPoint: input.originPoint,
        currentDayId: input.days[0]?.id ?? 'day-1',
        plannedDistanceM: input.plannedDistanceM,
        traveledDistanceM: 0,
        status: 'planned',
        days: input.days,
        ...(input.routeDetails ? { routeDetails: input.routeDetails } : {}),
      })
      tripIdRef.current = created.id
      setTripId(created.id)
      dayCacheRef.current.clear()
      await refresh()
    },
    [isDemo, getClient, refresh],
  )

  const updateTrip = useCallback(
    async (patch: TripPatchInput) => {
      if (isDemo) throw new Error('Sign in to update trips.')
      if (!tripId) throw new Error('No active trip selected.')
      await getClient().trip(tripId).edit(patch, revision)
      await refresh()
    },
    [isDemo, tripId, revision, getClient, refresh],
  )

  const deleteTrip = useCallback(async () => {
    if (isDemo) throw new Error('Sign in to delete trips.')
    if (!tripId) throw new Error('No active trip selected.')
    await getClient().trip(tripId).delete(revision)
    tripIdRef.current = null
    setTripId(null)
    dayCacheRef.current.clear()
    await refresh()
  }, [isDemo, tripId, revision, getClient, refresh])

  const accessClient = useCallback(() => {
    if (!tripId || myRole !== 'owner') throw Error('Only the owner can change trip access.')
    return getClient().trip(tripId)
  }, [tripId, myRole, getClient])

  const acceptInvite = useCallback(
    async (raw: string) => {
      const url = new URL(raw.trim())
      const trip = url.searchParams.get('trip'),
        invite = url.searchParams.get('invite')
      if (
        !serverOrigin ||
        !(
          url.origin === new URL(serverOrigin).origin ||
          (url.protocol === 'wanderwheel:' &&
            url.hostname === 'invite' &&
            (!url.searchParams.has('server') ||
              url.searchParams.get('server') === new URL(serverOrigin).origin))
        ) ||
        !trip ||
        !/^[a-f0-9]{24}$/.test(trip) ||
        !invite
      )
        throw Error('Use an invite link from your selected Wanderwheel server.')
      await getClient().redeemInvite(trip, invite)
      tripIdRef.current = trip
      setTripId(trip)
      setMyRole(null)
      setMembers([])
      dayCacheRef.current.clear()
      await refresh()
    },
    [serverOrigin, getClient, refresh],
  )

  const sendInvite = useCallback(
    async (email: string, role: InviteRole) => {
      if (isDemo) throw new Error('Sign in to send invites.')
      if (!tripId) throw new Error('No active trip selected.')
      await getClient().trip(tripId).sendInvite(email, role)
    },
    [isDemo, tripId, getClient],
  )

  const createInviteLink = useCallback(
    async (role: InviteRole) => {
      if (isDemo) throw new Error('Sign in to create invite links.')
      if (!tripId) throw new Error('No active trip selected.')
      return getClient().trip(tripId).inviteLink(role)
    },
    [isDemo, tripId, getClient],
  )

  useEffect(() => {
    void refresh()
  }, [refresh])

  useEffect(() => {
    const receive = (url: string | null) => {
      if (url && /[?&]invite=/.test(url)) setPendingUrl(url)
    }
    void Linking.getInitialURL().then(receive)
    const sub = Linking.addEventListener('url', ({ url }) => receive(url))
    return () => sub.remove()
  }, [])

  useEffect(() => {
    if (!pendingUrl || !session || !token || !serverOrigin || isDemoMode) return
    setPendingUrl('')
    void acceptInvite(pendingUrl).catch(() =>
      Alert.alert(
        'Could not join trip',
        'Check your account and server, then reopen the original invite link.',
      ),
    )
  }, [pendingUrl, session, token, serverOrigin, isDemoMode, acceptInvite])

  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active' && session && !isDemoMode) {
        void refresh()
      }
    })
    return () => sub.remove()
  }, [refresh, session, isDemoMode])

  const progress = !isDemo && snapshot?.scope === cacheScope && snapshot.trip.id === tripId
    ? snapshot.trip : null
  const [rideActive, setRideActive] = useState(false)
  const [now, setNow] = useState(() => Date.now())
  const departure = progress?.days[0]
  const waitingForStart = progress?.status === 'planned' && progress.progressSettings?.mode === 'gps'
    && (!progress.progressSettings.autoUpdateStatus || !departure ||
      new Intl.DateTimeFormat('sv-SE', {timeZone: departure.timeZone, year:'numeric', month:'2-digit', day:'2-digit'}).format(now) < departure.date)
  useEffect(() => {
    if (!waitingForStart) return
    setNow(Date.now())
    const clock = setInterval(() => setNow(Date.now()), 60000)
    return () => clearInterval(clock)
  }, [waitingForStart])
  const {tracking, error: trackingError, permissionNeeded: locationPermissionNeeded, resume: resumeProgressTracking} = useProgressTracking({
    tripId: myRole === 'owner' && !rideActive && !waitingForStart ? tripId : null,
    trip: myRole === 'owner' && !rideActive && !waitingForStart ? progress : null,
    origin: serverOrigin, token, cacheScope, refresh,
  })

  // Check for server-side changes without reloading the timeline on every poll.
  useEffect(() => {
    if (!progress || !serverOrigin || !token || !isReachable || progress.status === 'archived') return
    const client = createApiClient(serverOrigin, async () => token)
    let cancelled = false
    const timer = setInterval(async () => {
      if (AppState.currentState !== 'active') return
      try {
        const next = await client.trip(progress.id).read()
        if (!cancelled && next.revision > progress.revision) await refresh()
      } catch { /* Keep the cached journal available offline. */ }
    }, 60000)
    return () => { cancelled = true; clearInterval(timer) }
  }, [progress, serverOrigin, token, isReachable, refresh])

  return (
    <TripContext.Provider
      value={{
        tripId,
        trips,
        title,
        origin,
        days,
        route,
        setRideActive, progress, tracking, trackingError,
        locationPermissionNeeded, resumeProgressTracking,
        revision,
        myRole,
        status,
        plannedDistanceM,
        traveledDistanceM,
        routeDetails,
        dayIndex,
        setDayIndex,
        previewDay,
        timeline,
        demoDiscoveries,
        isDemo,
        isOffline,
        isFromCache,
        isSyncing,
        lastSyncedAt,
        pendingSyncCount,
        cacheScope,
        refresh,
        selectTrip,
        createTrip,
        updateTrip,
        deleteTrip,
        members,
        accessClient,
        canEdit: isDemo || myRole === 'owner' || myRole === 'editor',
        sendInvite,
        createInviteLink,
        clearCache,
        createStop,
        updateStop,
        checkInStop,
        deleteStop,
        createRide,
        updateRide,
        deleteRide,
        geocode,
        uploadMedia,
        getMediaURL,
        deleteStopMedia,
        deleteRideMedia,
      }}
    >
      {children}
    </TripContext.Provider>
  )
}

export function useTrip() {
  return useContext(TripContext)
}
