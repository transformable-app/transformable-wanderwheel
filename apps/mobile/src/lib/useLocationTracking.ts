import { useCallback, useEffect, useRef, useState } from 'react'
import * as Location from 'expo-location'
import { api } from './api'

export type LocationTrackingState = {
  sharing: boolean
  coords: [number, number] | null
  error: string | null
  toggle: () => Promise<void>
}

export function useLocationTracking(tripId?: string | null): LocationTrackingState {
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
    if (tripId && shareId) {
      await api.trip(tripId).revoke(shareId).catch(() => {})
    }
  }, [tripId])

  const start = useCallback(async () => {
    setError(null)
    const { status } = await Location.requestForegroundPermissionsAsync()
    if (status !== 'granted') {
      setError('Location permission is required to share live trip progress.')
      return
    }

    if (tripId) {
      try {
        const created = await api.trip(tripId).share({ recipients: [], durationMinutes: 240 })
        shareIdRef.current = created.id
      } catch {
        // Continue with local tracking even if backend share creation fails
      }
    }

    const sendSample = (loc: Location.LocationObject) => {
      const lng = loc.coords.longitude
      const lat = loc.coords.latitude
      setCoords([lng, lat])
      if (tripId && shareIdRef.current) {
        void api
          .trip(tripId)
          .send(shareIdRef.current, {
            point: [lng, lat],
            observedAt: new Date(loc.timestamp).toISOString(),
          })
          .catch(() => {})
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
  }, [tripId])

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
