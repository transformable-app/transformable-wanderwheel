import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react'
import { AppState } from 'react-native'
import * as Linking from 'expo-linking'
import { createApiClient } from './api'
import { useSession } from '@/auth/AuthProvider'
import { useServer } from '@/config/ServerProvider'
import { CACHE_PREFIX, cacheKeys, cacheStorage } from '@/cache/cacheStorage'
import { isTransientError } from '@/cache/network'
import { offlineQueue } from '@/cache/offlineQueue'
import { cities } from '@web/components/Journal/cities'
import type { TimelineItem } from '@/components/TimelineEntry'

export type PlaceMatch = {
  name: string
  point: [number, number]
  placeId?: string
}

export type TripDay = {
  id: string
  city: string
  region: string
  timeZone: string
  center: [number, number]
  date: string
  label?: string
}

type CachedTripPayload = {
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

const sampleDays: TripDay[] = cities.map(([city, region, tz, lng, lat], i) => ({
  id: `day-${i + 1}`,
  city,
  region,
  timeZone: `America/${tz}`,
  center: [lng, lat],
  date: `2026-06-${String(15 + i).padStart(2, '0')}`,
}))

const sampleTimeline: TimelineItem[] = [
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
}

export type StopPatchInput = {
  dayId?: string
  scheduledAt?: string
  visitedAt?: string
  note?: string
  mediaIds?: string[]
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
  title: string
  origin: string
  originPoint: [number, number]
  plannedDistanceM: number
  routeDetails?: string
  days: TripDay[]
}

export type TripPatchInput = {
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
  timeline: TimelineItem[]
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
  sendInvite: (email: string) => Promise<void>
  createInviteLink: () => Promise<{ token: string; slug?: string | null; tripId: string }>
  clearCache: () => Promise<void>
  createStop: (body: StopCreateInput) => Promise<void>
  updateStop: (id: string, patch: StopPatchInput, revision: number) => Promise<void>
  deleteStop: (id: string, revision: number) => Promise<void>
  createRide: (body: RideCreateInput) => Promise<void>
  updateRide: (id: string, patch: RidePatchInput, revision: number) => Promise<void>
  deleteRide: (id: string, revision: number) => Promise<void>
  geocode: (query: string) => Promise<PlaceMatch[]>
  uploadMedia: (uri: string, filename: string, mimeType?: string) => Promise<string>
}

const TripContext = createContext<TripContextValue>({
  tripId: null,
  trips: [],
  title: 'Coast to Coast',
  origin: [-75.17, 39.95],
  days: sampleDays,
  revision: 1,
  myRole: null,
  status: 'planned',
  plannedDistanceM: 0,
  traveledDistanceM: 0,
  routeDetails: undefined,
  dayIndex: 1,
  setDayIndex: () => {},
  timeline: sampleTimeline,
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
  sendInvite: async () => {},
  createInviteLink: async () => ({ token: '', tripId: '' }),
  clearCache: async () => {},
  createStop: async () => {},
  updateStop: async () => {},
  deleteStop: async () => {},
  createRide: async () => {},
  updateRide: async () => {},
  deleteRide: async () => {},
  geocode: async () => [],
  uploadMedia: async () => '',
})

export function TripProvider({ children }: { children: React.ReactNode }) {
  const { session, token, isDemoMode } = useSession()
  const { origin: serverOrigin, isReachable } = useServer()

  const cacheScope =
    session && serverOrigin && !isDemoMode ? `${serverOrigin}::${session.id}` : null

  const [tripId, setTripId] = useState<string | null>(null)
  const [trips, setTrips] = useState<TripSummary[]>([])
  const [title, setTitle] = useState('Coast to Coast')
  const [origin, setOrigin] = useState<[number, number]>([-75.17, 39.95])
  const [days, setDays] = useState<TripDay[]>(sampleDays)
  const [route, setRoute] = useState<[number, number][] | undefined>(undefined)
  const [revision, setRevision] = useState(1)
  const [myRole, setMyRole] = useState<'owner' | 'editor' | 'viewer' | null>(null)
  const [status, setStatus] = useState<TripStatus>('planned')
  const [plannedDistanceM, setPlannedDistanceM] = useState(0)
  const [traveledDistanceM, setTraveledDistanceM] = useState(0)
  const [routeDetails, setRouteDetails] = useState<string | undefined>(undefined)
  const [dayIndex, setDayIndexState] = useState(1)
  const [timeline, setTimeline] = useState<TimelineItem[]>(sampleTimeline)
  const [isDemo, setIsDemo] = useState(true)
  const [isOffline, setIsOffline] = useState(false)
  const [isFromCache, setIsFromCache] = useState(false)
  const [isSyncing, setIsSyncing] = useState(false)
  const [lastSyncedAt, setLastSyncedAt] = useState<number | null>(null)
  const [pendingSyncCount, setPendingSyncCount] = useState(0)

  const dayCacheRef = useRef<Map<string, TimelineItem[]>>(new Map())
  const dayIndexRef = useRef(dayIndex)
  dayIndexRef.current = dayIndex
  const tripIdRef = useRef<string | null>(tripId)
  tripIdRef.current = tripId

  const resetDemo = useCallback(() => {
    setTripId(null)
    setTrips([])
    setTitle('Coast to Coast')
    setOrigin([-75.17, 39.95])
    setDays(sampleDays)
    setRoute(undefined)
    setRevision(1)
    setMyRole(null)
    setStatus('planned')
    setPlannedDistanceM(0)
    setTraveledDistanceM(0)
    setRouteDetails(undefined)
    setDayIndexState(1)
    setTimeline(sampleTimeline)
    setIsDemo(true)
    setIsOffline(false)
    setIsFromCache(false)
    setLastSyncedAt(null)
    dayCacheRef.current.clear()
  }, [])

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
      if (cancelled || !entry?.value) return
      const cached = entry.value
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
    ) => {
      const others = allDays.filter((d) => d.id !== activeDayId)
      const BATCH_SIZE = 3
      for (let i = 0; i < others.length; i += BATCH_SIZE) {
        const batch = others.slice(i, i + BATCH_SIZE)
        await Promise.all(
          batch.map(async (day) => {
            try {
              const res = await client.trip(id).day(day.id)
              const items = res.timeline as TimelineItem[]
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
      resetDemo()
      return
    }
    setIsSyncing(true)
    try {
      const client = createApiClient(serverOrigin, async () => token)

      // Flush any offline-queued updates first
      await flushPendingQueue(cacheScope, client).catch(() => {})

      const list = await client.trips(1)
      setTrips(
        list.docs.map((d) => ({
          id: d.id,
          title: d.title,
          slug: d.slug,
          status: d.status,
          myRole: d.myRole,
        })),
      )
      const targetId = tripIdRef.current
      const first =
        (targetId ? list.docs.find((d) => d.id === targetId) : undefined) ?? list.docs[0]
      if (!first) {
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
      const [dayRes, routeRes] = await Promise.all([
        activeDay ? client.trip(first.id).day(activeDay.id) : Promise.resolve(null),
        client.trip(first.id).route().catch(() => null),
      ])
      const activeTimeline = (dayRes?.timeline ?? []) as TimelineItem[]
      const nextRoute = routeRes?.route?.coordinates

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
        void prefetchOtherDays(cacheScope, first.id, fullDays, activeDay.id, client)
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
    resetDemo,
    flushPendingQueue,
    prefetchOtherDays,
  ])

  const setDayIndex = useCallback(
    (nextIndex: number) => {
      setDayIndexState(nextIndex)
      if (isDemo) {
        setTimeline(nextIndex === 1 ? sampleTimeline : [])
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
          .then((entry) => {
            if (entry?.value && dayIndexRef.current === nextIndex) {
              dayCacheRef.current.set(targetDay.id, entry.value.timeline)
              setTimeline(entry.value.timeline)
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
            const items = res.timeline as TimelineItem[]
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
        name: r.region ? `${r.name}, ${r.region}` : r.name,
        point: [r.longitude, r.latitude],
      }))
    },
    [isDemo, serverOrigin, token, getClient],
  )

  const uploadMedia = useCallback(
    async (uri: string, filename: string, mimeType = 'image/jpeg') => {
      if (isDemo) {
        throw new Error('Photo uploads require signing in.')
      }
      const response = await fetch(uri)
      const blob = await response.blob()
      const typedBlob = blob.type ? blob : new Blob([blob], { type: mimeType })
      const doc = await getClient().uploadMedia(typedBlob, filename)
      return doc.id
    },
    [isDemo, getClient],
  )

  const selectTrip = useCallback(
    async (id: string) => {
      if (isDemo) return
      tripIdRef.current = id
      setTripId(id)
      dayCacheRef.current.clear()
      await refresh()
    },
    [isDemo, refresh],
  )

  const createTrip = useCallback(
    async (input: TripCreateInput) => {
      if (isDemo) throw new Error('Sign in to create trips.')
      const clientId =
        typeof globalThis.crypto?.randomUUID === 'function'
          ? globalThis.crypto.randomUUID()
          : `mob-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
      const created = await getClient().create({
        clientId,
        autoPlan: true,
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

  const sendInvite = useCallback(
    async (email: string) => {
      if (isDemo) throw new Error('Sign in to send invites.')
      if (!tripId) throw new Error('No active trip selected.')
      await getClient().trip(tripId).sendInvite(email)
    },
    [isDemo, tripId, getClient],
  )

  const createInviteLink = useCallback(async () => {
    if (isDemo) throw new Error('Sign in to create invite links.')
    if (!tripId) throw new Error('No active trip selected.')
    return getClient().trip(tripId).inviteLink()
  }, [isDemo, tripId, getClient])

  useEffect(() => {
    void refresh()
  }, [refresh])

  useEffect(() => {
    const sub = Linking.addEventListener('url', () => {
      void refresh()
    })
    return () => sub.remove()
  }, [refresh])

  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active' && session && !isDemoMode) {
        void refresh()
      }
    })
    return () => sub.remove()
  }, [refresh, session, isDemoMode])

  return (
    <TripContext.Provider
      value={{
        tripId,
        trips,
        title,
        origin,
        days,
        route,
        revision,
        myRole,
        status,
        plannedDistanceM,
        traveledDistanceM,
        routeDetails,
        dayIndex,
        setDayIndex,
        timeline,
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
        sendInvite,
        createInviteLink,
        clearCache,
        createStop,
        updateStop,
        deleteStop,
        createRide,
        updateRide,
        deleteRide,
        geocode,
        uploadMedia,
      }}
    >
      {children}
    </TripContext.Provider>
  )
}

export function useTrip() {
  return useContext(TripContext)
}
