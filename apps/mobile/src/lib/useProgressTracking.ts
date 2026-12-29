import { requestLocationForAction } from './locationPermission'
import { MobileError } from '@web/lib/wanderwheel/client'
import { useCallback, useEffect, useRef, useState } from 'react'
import { AppState, type AppStateStatus } from 'react-native'
import * as Location from 'expo-location'
import { createApiClient } from './api'
import { isTransientError } from '@/cache/network'
import {
  acceptGPSFix,
  shouldTrackProgress,
  type GPSFix,
  type ProgressDay,
} from './progressTracking'
import { progressQueue } from './progressQueue'
import { sendProgress } from './progressSync'
import { PROGRESS_LOCATION_TASK } from './progressLocationTask'

export type ProgressTrip = {
  id: string
  revision: number
  days: ProgressDay[]
  currentDayId: string | null
  status: 'planned' | 'active' | 'completed' | 'archived'
  plannedDistanceM: number
  traveledDistanceM: number
  progressSettings?: {
    mode: 'manual' | 'schedule' | 'gps'
    autoAdvanceDay: boolean
    autoUpdateDistance: boolean
    autoUpdateStatus: boolean
    autoDetectArrivals: boolean
    autoCompleteTrip: boolean
    backgroundTracking: boolean
    paused: boolean
  }
  progressUpdatedAt?: string
  arrivedDayIds?: string[]
}
export type UseProgressTrackingInput = {
  tripId: string | null
  trip: ProgressTrip | null
  origin: string | null
  token: string | null
  cacheScope: string | null
  refresh: () => Promise<void>
}

function toFix(location: Location.LocationObject): GPSFix {
  return {
    latitude: location.coords.latitude,
    longitude: location.coords.longitude,
    accuracy: location.coords.accuracy,
    speed: location.coords.speed,
    timestamp: location.timestamp,
  }
}

export function useProgressTracking({
  tripId,
  trip,
  origin,
  token,
  cacheScope,
  refresh,
}: UseProgressTrackingInput): {
  error: string | null
  tracking: boolean
  permissionNeeded: boolean
  resume: () => Promise<void>
} {
  const [error, setError] = useState<string | null>(null)
  const [tracking, setTracking] = useState(false)
  const revisionRef = useRef(trip?.revision ?? 0)
  const syncBusyRef = useRef(false)
  const [permissionNeeded, setPermissionNeeded] = useState(false)
  const [permissionRevision, recheck] = useState(0)
  const requesting = useRef(false)
  const resume = async () => {
    if (requesting.current || !tripId || !trip) return
    requesting.current = true
    try {
      if (tracking && trip.progressSettings?.backgroundTracking) {
        await requestLocationForAction('Allow background location to track trip progress when Wanderwheel is closed. Foreground tracking will continue without it.', true)
      } else {
        await requestLocationForAction('Allow location to record driving distance and detect arrivals.')
      }
      recheck((n) => n + 1)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to request location.')
    } finally {
      requesting.current = false
    }
  }
  const tripSnapshotKey = trip
    ? JSON.stringify([
        trip.id,
        trip.days,
        trip.currentDayId,
        trip.status,
        trip.progressSettings,
        trip.arrivedDayIds,
      ])
    : ''

  useEffect(() => {
    revisionRef.current = trip?.revision ?? revisionRef.current
  }, [trip?.revision])

  const sync = useCallback(async () => {
    if (!tripId || !origin || !token || !cacheScope || syncBusyRef.current) return
    syncBusyRef.current = true
    try {
      let state = await progressQueue.get(cacheScope, tripId)
      let retried = false
      while (state.items.length) {
        const item = state.items[0]
        try {
          const result = await sendProgress(origin, token, tripId, revisionRef.current, item)
          if (Number.isFinite(result.revision)) revisionRef.current = result.revision
          await progressQueue.acknowledge(cacheScope, tripId, item.clientId)
        } catch (err) {
          if (err instanceof MobileError && err.status === 412) {
            const latest = await createApiClient(origin, async () => token)
              .trip(tripId)
              .read()
            if (retried || revisionRef.current === latest.revision) break
            retried = true
            revisionRef.current = latest.revision
            continue
          } else if (
            err instanceof MobileError &&
            ['STALE_SEQUENCE', 'STALE_UPDATE'].includes(err.code)
          ) {
            // The server has already advanced beyond this event.
            await progressQueue.acknowledge(cacheScope, tripId, item.clientId)
          } else if (isTransientError(err)) {
            break
          } else if (
            err instanceof Error &&
            'status' in err &&
            (err as { status: number }).status === 409
          ) {
            setError(
              'Trip progress changed on another device. Your queued progress is saved and will retry after refresh.',
            )
            await refresh().catch(() => {})
            break
          } else {
            setError(err instanceof Error ? err.message : 'Progress sync failed.')
            break
          }
        }
        retried = false
        state = await progressQueue.get(cacheScope, tripId)
      }
      if (!state.items.length) setError(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Progress sync failed.')
    } finally {
      syncBusyRef.current = false
    }
  }, [tripId, origin, token, cacheScope, refresh])

  useEffect(() => {
    const eligible = Boolean(
      tripId &&
      trip &&
      trip.id === tripId &&
      cacheScope &&
      trip.status !== 'completed' &&
      trip.status !== 'archived' &&
      shouldTrackProgress(trip.progressSettings),
    )
    if (!eligible || !trip || !tripId || !cacheScope) {
      setTracking(false)
      setPermissionNeeded(false)
      setError(null)
      void progressQueue.setTaskConfig(null)
      void Location.stopLocationUpdatesAsync(PROGRESS_LOCATION_TASK).catch(() => {})
      return
    }
    let cancelled = false
    let subscription: Location.LocationSubscription | null = null
    const settings = trip.progressSettings!
    const days = trip.days

    const process = async (location: Location.LocationObject) => {
      if (cancelled) return
      const fix = toFix(location)
      const state = await progressQueue.get(cacheScope, tripId)
      const result = acceptGPSFix(
        state.previousFix,
        fix,
        days,
        [...new Set([...(trip.arrivedDayIds ?? []), ...state.arrivedDayIds])],
        trip.currentDayId,
      )
      if (
        cancelled ||
        !acceptGPSFix(null, fix, []) ||
        (state.previousFix && fix.timestamp <= state.previousFix.timestamp)
      )
        return
      await progressQueue.updateFix(cacheScope, tripId, fix)
      if (!result) return
      const distanceM = settings.autoUpdateDistance ? result.distanceM : 0
      const arrivedDayId =
        settings.autoDetectArrivals || settings.autoCompleteTrip ? result.arrivedDayId : undefined
      if (distanceM > 0 || arrivedDayId) {
        await progressQueue.append(
          cacheScope,
          tripId,
          distanceM,
          new Date(fix.timestamp).toISOString(),
          arrivedDayId,
        )
        void sync().catch(() => {})
      }
    }

    const processSafely = (location: Location.LocationObject) => {
      void process(location).catch((err) =>
        setError(err instanceof Error ? err.message : 'Unable to process location.'),
      )
    }

    void (async () => {
      try {
        const foreground = await Location.getForegroundPermissionsAsync()
        if (cancelled) return
        if (!foreground.granted) {
          setTracking(false)
          setPermissionNeeded(true)
          await progressQueue.setTaskConfig(null)
          await Location.stopLocationUpdatesAsync(PROGRESS_LOCATION_TASK).catch(() => {})
          return
        }

        if (settings.backgroundTracking) {
          const backgroundPermission = await Location.getBackgroundPermissionsAsync()
          if (cancelled) return
          setPermissionNeeded(!backgroundPermission.granted)
          if (backgroundPermission.granted) {
            const state = await progressQueue.get(cacheScope, tripId)
            await progressQueue.setTaskConfig({
              tripId,
              cacheScope,
              days,
              currentDayId: trip.currentDayId,
              arrivedDayIds: trip.arrivedDayIds ?? [],
              deviceId: state.deviceId,
              autoUpdateDistance: settings.autoUpdateDistance,
              autoDetectArrivals: settings.autoDetectArrivals || settings.autoCompleteTrip,
            })
            if (cancelled) return
            if (await Location.hasStartedLocationUpdatesAsync(PROGRESS_LOCATION_TASK)) {
              await Location.stopLocationUpdatesAsync(PROGRESS_LOCATION_TASK)
            }
            await Location.startLocationUpdatesAsync(PROGRESS_LOCATION_TASK, {
              accuracy: Location.Accuracy.Balanced,
              timeInterval: 60_000,
              distanceInterval: 30,
              pausesUpdatesAutomatically: true,
              showsBackgroundLocationIndicator: true,
              foregroundService: {
                notificationTitle: 'Wanderwheel trip progress',
                notificationBody: 'Updating private trip progress.',
                notificationColor: '#a83f21',
              },
            })
          } else {
            await progressQueue.setTaskConfig(null)
            subscription = await Location.watchPositionAsync(
              { accuracy: Location.Accuracy.Balanced, timeInterval: 30_000, distanceInterval: 20 },
              processSafely,
            )
          }
        } else {
          setPermissionNeeded(false)
          await progressQueue.setTaskConfig(null)
          await Location.stopLocationUpdatesAsync(PROGRESS_LOCATION_TASK).catch(() => {})
          subscription = await Location.watchPositionAsync(
            { accuracy: Location.Accuracy.Balanced, timeInterval: 30_000, distanceInterval: 20 },
            processSafely,
          )
        }
        if (cancelled) {
          subscription?.remove()
          return
        }
        setError(null)
        setTracking(true)
        await sync()
      } catch (err) {
        if (!cancelled) {
          setTracking(false)
          setError(err instanceof Error ? err.message : 'Unable to start trip progress tracking.')
        }
      }
    })()

    return () => {
      cancelled = true
      subscription?.remove()
      void progressQueue.updateFix(cacheScope, tripId, null)
    }
  }, [tripId, tripSnapshotKey, cacheScope, sync, permissionRevision])

  useEffect(() => {
    if (
      !shouldTrackProgress(trip?.progressSettings) ||
      !trip ||
      ['completed', 'archived'].includes(trip.status)
    )
      return
    const onState = (state: AppStateStatus) => {
      if (state === 'active') {
        if (!requesting.current) recheck((n) => n + 1)
        void sync()
      }
    }
    const listener = AppState.addEventListener('change', onState)
    return () => listener.remove()
  }, [sync, tripSnapshotKey])

  return { error, tracking, permissionNeeded, resume }
}
