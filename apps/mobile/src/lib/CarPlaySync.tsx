import { useEffect, useRef, useState } from 'react'
import { uuid } from 'expo-modules-core'
import { useSession } from '@/auth/AuthProvider'
import { useServer } from '@/config/ServerProvider'
import { createApiClient } from '@/lib/api'
import { useTrip, type Soundtrack } from '@/lib/TripContext'
import { useLocationTracking } from '@/lib/useLocationTracking'
import { useWeather } from '@/lib/useWeather'
import {
  addCarPlayListener,
  getAppleMusicNowPlaying,
  isCarPlayAvailable,
  speakCarPlayBriefing,
  updateCarPlaySnapshot,
  type CarPlayPitStopSnapshot,
} from '../../modules/wanderwheel-carplay/src'

export function CarPlaySync() {
  const { session, token, isDemoMode } = useSession()
  const { origin, config } = useServer()
  const {
    tripId,
    trips,
    title,
    days,
    dayIndex,
    setDayIndex,
    timeline,
    demoDiscoveries,
    myRole,
    isDemo,
    isOffline,
    selectTrip,
    checkInStop,
    createStop,
  } = useTrip()
  const { sharing, toggle: toggleLocationShare } = useLocationTracking()

  const currentDay = days[dayIndex] ?? days[0]
  const { weather } = useWeather(currentDay?.center)
  const [pitStops, setPitStops] = useState<CarPlayPitStopSnapshot[]>([])
  const pitStopsRef = useRef<CarPlayPitStopSnapshot[]>([])
  pitStopsRef.current = pitStops

  const jellyfinEnabled = Boolean(
    session?.capabilities?.jellyfin ?? config?.capabilities?.jellyfin,
  )

  useEffect(() => {
    if (!isCarPlayAvailable()) return

    const dayTitle = currentDay
      ? `Day ${dayIndex + 1} · ${currentDay.label ?? currentDay.city}`
      : 'Today'
    const weatherSummary = weather ? `${weather.temp}°F · ${weather.kind}` : undefined

    updateCarPlaySnapshot({
      isSignedIn: Boolean(session),
      isDemo,
      isOffline,
      canEdit: myRole === 'owner' || myRole === 'editor' || isDemo,
      tripTitle: title,
      dayIndex,
      dayTitle,
      weatherSummary,
      sharingLocation: sharing,
      preferredNavApp: 'apple_maps',
      stops: timeline.map((item) => {
        const iso = item.visitedAt || item.scheduledAt || item.startedAt
        const timeLabel = iso
          ? new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
          : undefined
        return {
          id: item.id,
          name: item.name,
          kind: item.kind,
          status: item.status ?? 'planned',
          timeLabel,
          note: item.note ?? undefined,
          revision: item.revision,
          lat: item.point?.[1],
          lng: item.point?.[0],
        }
      }),
      days: days.map((d) => ({
        id: d.id,
        city: d.city,
        region: d.region,
        date: d.date,
        label: d.label,
      })),
      trips: trips.map((t) => ({
        id: t.id,
        title: t.title,
        status: t.status,
      })),
      pitStops,
    })
  }, [
    session,
    isDemo,
    isOffline,
    myRole,
    title,
    dayIndex,
    currentDay,
    weather,
    sharing,
    timeline,
    days,
    trips,
    pitStops,
  ])

  useEffect(() => {
    if (!isCarPlayAvailable()) return

    async function captureSoundtrack(): Promise<Soundtrack | undefined> {
      const appleTrack = await getAppleMusicNowPlaying().catch(() => null)
      if (appleTrack) return appleTrack

      if (jellyfinEnabled && origin && token && !isDemoMode) {
        try {
          const client = createApiClient(origin, async () => token)
          const res = await client.jellyfinNowPlaying()
          if (res.nowPlaying) {
            return {
              title: res.nowPlaying.title,
              artist: res.nowPlaying.artist,
              album: res.nowPlaying.album,
              source: 'jellyfin',
            }
          }
        } catch {
          // Best-effort soundtrack capture
        }
      }
      return undefined
    }

    const subs = [
      addCarPlayListener('onCarPlayCheckIn', ({ stopId, revision }) => {
        void (async () => {
          const soundtrack = await captureSoundtrack()
          await checkInStop(stopId, revision, soundtrack).catch(() => {})
        })()
      }),
      addCarPlayListener('onCarPlayPlayBriefing', () => {
        void (async () => {
          if (tripId && currentDay && origin && token && !isDemoMode) {
            try {
              const client = createApiClient(origin, async () => token)
              const briefing = await client.trip(tripId).briefing(currentDay.id)
              speakCarPlayBriefing(`${briefing.headline}. ${briefing.summary}`)
              return
            } catch {
              // Fall back to local summary when offline
            }
          }
          const fallback = currentDay
            ? `Day ${dayIndex + 1} in ${currentDay.city}. ${weather ? `${weather.temp} degrees and ${weather.kind}.` : ''}`
            : 'No active trip day.'
          speakCarPlayBriefing(fallback)
        })()
      }),
      addCarPlayListener('onCarPlayToggleLiveShare', () => {
        void toggleLocationShare()
      }),
      addCarPlayListener('onCarPlaySelectDay', ({ index }) => {
        setDayIndex(index)
      }),
      addCarPlayListener('onCarPlaySelectTrip', ({ tripId: nextTripId }) => {
        void selectTrip(nextTripId)
      }),
      addCarPlayListener('onCarPlayRequestPitStops', ({ category }) => {
        void (async () => {
          if (isDemoMode || !tripId || !origin || !token) {
            if (demoDiscoveries.length > 0) {
              const filtered = demoDiscoveries.filter((d) => {
                if (category === 'camp') return d.kind === 'camp'
                if (category === 'utility' || category === 'fuel') return d.kind === 'utility'
                return d.kind === 'stop' || d.kind === 'event'
              })
              setPitStops((prev) => [
                ...prev.filter((p) => p.category !== category),
                ...filtered.slice(0, 12).map((d) => ({
                  id: d.id,
                  name: d.name,
                  subtitle: d.summary ?? d.kind,
                  category,
                  lat: d.point[1],
                  lng: d.point[0],
                })),
              ])
            }
            return
          }
          const client = createApiClient(origin, async () => token)
          try {
            if (category === 'fuel') {
              const res = await client.trip(tripId).fuelStops()
              const next: CarPlayPitStopSnapshot[] = res.targets.flatMap((t) =>
                t.stations.map((s) => ({
                  id: s.placeId,
                  name: s.name,
                  subtitle: s.connectors?.length
                    ? `${s.connectors.join('/')} · ${(s.distanceFromTargetM / 1609.34).toFixed(1)} mi`
                    : `${(s.distanceFromTargetM / 1609.34).toFixed(1)} mi off route`,
                  category: 'fuel',
                  lat: s.point[1],
                  lng: s.point[0],
                })),
              )
              setPitStops((prev) => [
                ...prev.filter((p) => p.category !== 'fuel'),
                ...next.slice(0, 12),
              ])
            } else {
              const res = await client.trip(tripId).suggestStops({
                dayId: currentDay?.id,
                kind: category,
                limit: 12,
              })
              const next: CarPlayPitStopSnapshot[] = res.suggestions.map((s, idx) => ({
                id: s.discoveryId || s.placeId || `${category}-${idx}`,
                name: s.name,
                subtitle: s.address || s.summary,
                category,
                lat: s.point[1],
                lng: s.point[0],
              }))
              setPitStops((prev) => [
                ...prev.filter((p) => p.category !== category),
                ...next,
              ])
            }
          } catch {
            // Keep existing cached pit stops on network failure
          }
        })()
      }),
      addCarPlayListener('onCarPlayAddPitStop', ({ pitStopId }) => {
        const match = pitStopsRef.current.find((p) => p.id === pitStopId)
        if (!match || !currentDay) return
        // The mobile API requires a UUID clientId; React Native has no global
        // crypto.randomUUID, so use the native generator from expo-modules-core.
        const clientId = uuid.v4()
        void createStop({
          dayId: currentDay.id,
          name: match.name,
          kind: match.category === 'camp' ? 'camp' : 'stop',
          scheduledAt: new Date().toISOString(),
          point: [match.lng, match.lat],
          clientId,
        }).catch(() => {})
      }),
    ]

    return () => {
      for (const sub of subs) sub.remove()
    }
  }, [
    tripId,
    currentDay,
    dayIndex,
    origin,
    token,
    isDemoMode,
    jellyfinEnabled,
    weather,
    demoDiscoveries,
    checkInStop,
    createStop,
    selectTrip,
    setDayIndex,
    toggleLocationShare,
  ])

  return null
}
