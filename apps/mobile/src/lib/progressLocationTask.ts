import { secureSession } from '@/auth/secureSession'
import { serverStorage, demoStorage } from '@/config/serverStorage'
import { normalizeServerOrigin } from '@/config/server'
import { API_ORIGIN, createApiClient } from './api'
import { sendProgress } from './progressSync'
import type { ProgressTaskConfig } from './progressQueue'
import * as Location from 'expo-location'
import * as TaskManager from 'expo-task-manager'
import { acceptGPSFix, type GPSFix } from './progressTracking'
import { progressQueue } from './progressQueue'

export const PROGRESS_LOCATION_TASK = 'wanderwheel-private-progress-location'

// Credentials stay in SecureStore. When the phone is locked or offline,
// the foreground sync can replay these same idempotent increments later.
async function flushBackground(config: ProgressTaskConfig) {
  const { cacheScope, tripId } = config
  const token = await secureSession.get()
  if (!token || (await demoStorage.get())) return
  const origin = normalizeServerOrigin((await serverStorage.get()) || API_ORIGIN)
  if (!cacheScope.startsWith(origin + '::')) return
  const client = createApiClient(origin, async () => token)
  const owner = await client.me()
  if (cacheScope !== origin + '::' + owner.id) return
  const trip = await client.trip(tripId).read()
  const active = await progressQueue.getTaskConfig()
  if (active?.tripId !== tripId || active.cacheScope !== cacheScope) return
  const settings = trip.progressSettings
  if (
    trip.myRole !== 'owner' ||
    !settings?.backgroundTracking ||
    settings.mode !== 'gps' ||
    settings.paused ||
    trip.status === 'archived' ||
    trip.status === 'completed'
  ) {
    await progressQueue.setTaskConfig(null)
    await Location.stopLocationUpdatesAsync(PROGRESS_LOCATION_TASK)
    return
  }
  await progressQueue.setTaskConfig({
    ...config,
    currentDayId: trip.currentDayId,
    arrivedDayIds: trip.arrivedDayIds ?? [],
    days: trip.planningDays ?? trip.days,
    autoUpdateDistance: settings.autoUpdateDistance,
    autoDetectArrivals: settings.autoDetectArrivals || settings.autoCompleteTrip,
  })
  let revision = trip.revision
  const state = await progressQueue.get(cacheScope, tripId)
  for (const event of state.items.slice(0, 20)) {
    const saved = await sendProgress(origin, token, tripId, revision, event)
    revision = saved.revision
    await progressQueue.acknowledge(cacheScope, tripId, event.clientId)
    if (saved.status === 'completed') {
      await progressQueue.setTaskConfig(null)
      await Location.stopLocationUpdatesAsync(PROGRESS_LOCATION_TASK)
      break
    }
  }
}

if (!TaskManager.isTaskDefined(PROGRESS_LOCATION_TASK)) {
  TaskManager.defineTask(PROGRESS_LOCATION_TASK, async ({ data, error }) => {
    const taskData = data as { locations?: Location.LocationObject[] } | undefined
    if (error || !Array.isArray(taskData?.locations)) return
    const config = await progressQueue.getTaskConfig()
    if (!config) return
    for (const location of taskData.locations) {
      const fix: GPSFix = {
        latitude: location.coords.latitude,
        longitude: location.coords.longitude,
        accuracy: location.coords.accuracy,
        speed: location.coords.speed,
        timestamp: location.timestamp,
      }
      const state = await progressQueue.get(config.cacheScope, config.tripId)
      const result = acceptGPSFix(
        state.previousFix,
        fix,
        config.days,
        [...config.arrivedDayIds, ...state.arrivedDayIds],
        config.currentDayId,
      )
      if (
        !acceptGPSFix(null, fix, []) ||
        (state.previousFix && fix.timestamp <= state.previousFix.timestamp)
      )
        continue
      await progressQueue.updateFix(config.cacheScope, config.tripId, fix)
      if (!result) continue
      const distanceM = config.autoUpdateDistance ? result.distanceM : 0
      const arrivedDayId = config.autoDetectArrivals ? result.arrivedDayId : undefined
      if (distanceM > 0 || arrivedDayId) {
        await progressQueue.append(
          config.cacheScope,
          config.tripId,
          distanceM,
          new Date(fix.timestamp).toISOString(),
          arrivedDayId,
        )
      }
    }
    await flushBackground(config).catch(() => {
      /* Keep queued events for the next sync. */
    })
  })
}
