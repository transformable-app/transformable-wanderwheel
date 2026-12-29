import { Alert } from 'react-native'
import { useCallback, useEffect, useRef, useState } from 'react'
import * as Location from 'expo-location'
import { requestLocationForAction } from './locationPermission'
import { createApiClient } from './api'
import { useSession } from '@/auth/AuthProvider'
import { useServer } from '@/config/ServerProvider'
import { useTrip } from './TripContext'
import { isTransientError } from '@/cache/network'
import { offlineQueue } from '@/cache/offlineQueue'

export type LocationTrackingState = {
  sharing: boolean
  coords: [number, number] | null
  error: string | null
  toggle: () => Promise<void>
}

export function useLocationTracking(tripIdOverride?: string | null): LocationTrackingState {
  const { token } = useSession()
  const { origin } = useServer()
  const { tripId: activeTripId, cacheScope } = useTrip()
  const tripId = tripIdOverride ?? activeTripId

  const [sharing, setSharing] = useState(false)
  const [coords, setCoords] = useState<[number, number] | null>(null)
  const [error, setError] = useState<string | null>(null)

  const subRef = useRef<Location.LocationSubscription | null>(null)
  const shareIdRef = useRef<string | null>(null)

  const stop = useCallback(async () => {
    subRef.current?.remove()
    subRef.current = null
    const shareId = shareIdRef.current
    shareIdRef.current = null
    setSharing(false)
    if (tripId && shareId && origin && token) {
      const client = createApiClient(origin, async () => token)
      await client.trip(tripId).revoke(shareId).catch(() => {})
    }
  }, [tripId, origin, token])

  const start = useCallback(async () => {
    setError(null)
    try {
      if (!(await requestLocationForAction('Allow location to share live trip progress.'))) return

      const client = origin && token ? createApiClient(origin, async () => token) : null

      if (tripId && client) {
        try {
          const created = await client.trip(tripId).share({ recipients: [], durationMinutes: 240 })
          shareIdRef.current = created.id
        } catch {
          // Continue with local tracking and queue samples when offline
        }
      }

      const sendSample = (loc: Location.LocationObject) => {
        const lng = loc.coords.longitude
        const lat = loc.coords.latitude
        const observedAt = new Date(loc.timestamp).toISOString()
        setCoords([lng, lat])

        if (!tripId) return

        const payload = { point: [lng, lat] as [number, number], observedAt }
        const shareId = shareIdRef.current

        if (client && shareId) {
          void client
            .trip(tripId)
            .send(shareId, payload)
            .catch((err) => {
              if (isTransientError(err) && cacheScope) {
                void offlineQueue.enqueue(cacheScope, {
                  kind: 'location_sample',
                  tripId,
                  shareId,
                  payload,
                })
              }
            })
        } else if (cacheScope) {
          void offlineQueue.enqueue(cacheScope, {
            kind: 'location_sample',
            tripId,
            shareId: null,
            payload,
          })
        }
      }

      try {
        const initial = await Location.getCurrentPositionAsync({
          accuracy: Location.Accuracy.Balanced,
        })
        sendSample(initial)
      } catch {
        // Initial fix may fail indoors; watchPositionAsync will still deliver updates
      }

      subRef.current = await Location.watchPositionAsync(
        {
          accuracy: Location.Accuracy.Balanced,
          timeInterval: 30_000,
          distanceInterval: 50,
        },
        sendSample,
      )
      setSharing(true)
    } catch (err) {
      await stop()
      const message = err instanceof Error ? err.message : 'Unable to start location sharing.'
      setError(message)
      Alert.alert('Location unavailable', message)
    }
  }, [tripId, origin, token, cacheScope, stop])

  const toggle = useCallback(async () => {
    if (sharing) {
      await stop()
    } else {
      await start()
    }
  }, [sharing, start, stop])

  useEffect(() => {
    return () => {
      subRef.current?.remove()
      subRef.current = null
    }
  }, [])

  return { sharing, coords, error, toggle }
}
