import { requestLocationForAction } from '../lib/locationPermission'
import { itineraryMapKey } from '@/lib/itineraryMapKey'
import { progressRoute } from '@/lib/progressRoute'
import React, { useEffect, useMemo, useRef, useState } from 'react'
import { Alert, Platform, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import MapView, { Marker, Polyline, UrlTile, type Region } from 'react-native-maps'
import * as Location from 'expo-location'
import Svg, { G, Path, Rect } from 'react-native-svg'
import { Bike, Bus, Compass, LocateFixed, MapPin, Music2, Pause, Play, Radar, Route } from 'lucide-react-native'
import { useTheme } from '@/theme/ThemeProvider'
import { useMotion } from '@/theme/MotionProvider'
import { fonts } from '@/theme/tokens'

type Place = { name: string; point?: number[]; kind: string }

type Props = {
  days: { city: string; center: number[] }[]
  index: number
  places: Place[]
  origin: number[]
  route?: number[][]
  progressFraction?: number
  animateVan?: boolean
  liveCoords?: [number, number] | null
  onSelectDay?: (i: number) => void
  onSelectPlace?: (i: number) => void
}

function NV200RoofMarker({ angle }: { angle: number }) {
  return (
    <Svg width={40} height={40} viewBox="-22 -22 44 44">
      <G transform={`rotate(${angle} 0 0)`} stroke="#263a3b" strokeWidth={1.2} strokeLinejoin="round">
        <Rect x={-12} y={-10} width={7} height={4} rx={1} fill="#263a3b" />
        <Rect x={7} y={-10} width={6} height={4} rx={1} fill="#263a3b" />
        <Rect x={-12} y={6} width={7} height={4} rx={1} fill="#263a3b" />
        <Rect x={7} y={6} width={6} height={4} rx={1} fill="#263a3b" />
        <Path d="M-17-8 Q-19 0-17 8 H11 Q18 8 19 3 V-3 Q18-8 11-8Z" fill="#faf8ef" />
        <Path d="M7-6 12-5 Q15 0 12 5 L7 6Z" fill="#82afb2" />
        <Rect x={-13} y={-5} width={17} height={10} rx={2} fill="#e6e3d8" />
        <Path d="M16-5V-2 M16 2V5" stroke="#edc776" strokeWidth={2} />
        <Path d="M-17-6V-4 M-17 4V6" stroke="#b44e37" strokeWidth={2} />
      </G>
    </Svg>
  )
}

const frameMs = 50
const totalTravelMs = 16000
const restFrames = 2000 / frameMs

function moveToRegion(map: MapView | null, region: Region, animated: boolean) {
  if (!map) return
  if (animated || Platform.OS !== 'ios') {
    map.animateToRegion(region, animated ? 450 : 0)
    return
  }
  // iOS still animates animateToRegion at duration 0, so fit the region's corners instead.
  const { latitude, longitude, latitudeDelta, longitudeDelta } = region
  const clamp = (value: number, limit: number) => Math.max(-limit, Math.min(limit, value))
  map.fitToCoordinates(
    [
      { latitude: clamp(latitude - latitudeDelta / 2, 85), longitude: clamp(longitude - longitudeDelta / 2, 180) },
      { latitude: clamp(latitude + latitudeDelta / 2, 85), longitude: clamp(longitude + longitudeDelta / 2, 180) },
    ],
    { animated: false },
  )
}

function MovingVan({
  coords,
  heading,
  paused,
}: {
  coords: { latitude: number; longitude: number }[]
  heading: number
  paused: boolean
}) {
  const { reduceMotion, motionReady } = useMotion()
  const [frame, setFrame] = useState(0)
  const legs = coords.length - 1
  const framesPerLeg = legs > 0 ? Math.max(1, totalTravelMs / frameMs / legs) : 1

  useEffect(() => {
    if (reduceMotion) setFrame(0)
    if (!motionReady || reduceMotion || paused || legs < 1) return
    const timer = setInterval(() => {
      setFrame((prev) => (prev + 1) % (legs * framesPerLeg + restFrames))
    }, frameMs)
    return () => clearInterval(timer)
  }, [legs, motionReady, paused, reduceMotion])

  if (!coords.length) return null
  const progress = Math.min(frame / framesPerLeg, legs)
  const leg = Math.min(Math.floor(progress), Math.max(0, legs - 1))
  const from = coords[leg]
  const to = coords[leg + 1] ?? from
  // The SVG points east. Scale longitude for latitude and invert north for SVG's downwards Y.
  const east = (to.longitude - from.longitude) * Math.cos(((from.latitude + to.latitude) * Math.PI) / 360)
  const south = from.latitude - to.latitude
  const angle = (Math.atan2(south, east) * 180) / Math.PI - heading
  const fraction = progress - leg
  const coordinate = {
    latitude: from.latitude + (to.latitude - from.latitude) * fraction,
    longitude: from.longitude + (to.longitude - from.longitude) * fraction,
  }

  return (
    <Marker coordinate={coordinate} anchor={{ x: 0.5, y: 0.5 }}>
      <NV200RoofMarker angle={angle} />
    </Marker>
  )
}

export function JournalMap({
  days,
  index,
  places,
  origin,
  route,
  progressFraction,
  animateVan = true,
  liveCoords: externalLiveCoords,
  onSelectDay,
  onSelectPlace,
}: Props) {
  const { colors } = useTheme()
  const { animationsDisabled, reduceMotion } = useMotion()
  // Read through a ref so toggling the setting does not refocus the map or restart location.
  const animateCameraRef = useRef(!animationsDisabled)
  useEffect(() => {
    animateCameraRef.current = !animationsDisabled
  }, [animationsDisabled])
  const mapRef = useRef<MapView>(null)
  const [mode, setMode] = useState<'route' | 'nearby'>('route')
  const [radar, setRadar] = useState(false)

  // AIRMap can abort when nearby pins are replaced in place. When the selected
  // stop changes, snap the map back to the route view instead of swapping the
  // overlay set under a live nearby (or radar) session.
  const placesSignature = useMemo(
    () => places.map((p) => `${p.name}\u0001${p.kind}\u0001${p.point?.join(',') ?? ''}`).join('\u0002'),
    [places],
  )
  useEffect(() => {
    setMode('route')
  }, [placesSignature])
  const [heading, setHeading] = useState(0)
  const [vanPaused, setVanPaused] = useState(false)
  const [liveVan, setLiveVan] = useState(false)
  const [deviceCoord, setDeviceCoord] = useState<{ latitude: number; longitude: number } | null>(null)
  const [deviceHeading, setDeviceHeading] = useState<number | null>(null)
  const prevDeviceCoordRef = useRef<{ latitude: number; longitude: number } | null>(null)
  const locationSubRef = useRef<Location.LocationSubscription | null>(null)

  useEffect(() => {
    if (!liveVan) {
      locationSubRef.current?.remove()
      locationSubRef.current = null
      return
    }

    let active = true
    const applyLocation = (loc: Location.LocationObject, centerMap = false) => {
      if (!active) return
      const next = { latitude: loc.coords.latitude, longitude: loc.coords.longitude }
      const prev = prevDeviceCoordRef.current
      if (loc.coords.heading != null && loc.coords.heading >= 0) {
        setDeviceHeading(loc.coords.heading - 90)
      } else if (prev && (prev.latitude !== next.latitude || prev.longitude !== next.longitude)) {
        const east = (next.longitude - prev.longitude) * Math.cos(((prev.latitude + next.latitude) * Math.PI) / 360)
        const south = prev.latitude - next.latitude
        setDeviceHeading((Math.atan2(south, east) * 180) / Math.PI)
      }
      prevDeviceCoordRef.current = next
      setDeviceCoord(next)
      if (centerMap) {
        moveToRegion(
          mapRef.current,
          {
            ...next,
            latitudeDelta: mode === 'nearby' ? 0.12 : 1.5,
            longitudeDelta: mode === 'nearby' ? 0.12 : 1.5,
          },
          animateCameraRef.current,
        )
      }
    }

    ;(async () => {
      const allowed = await requestLocationForAction('Allow location to show your live van on the map.')
      if (!active) return
      if (!allowed) {
        setLiveVan(false)
        return
      }

      try {
        const initial = await Location.getCurrentPositionAsync({
          accuracy: Location.Accuracy.Balanced,
        })
        applyLocation(initial, true)
      } catch {
        // Initial fix may fail indoors; watchPositionAsync will still deliver updates
      }

      if (!active) return
      const subscription = await Location.watchPositionAsync(
        {
          accuracy: Location.Accuracy.Balanced,
          timeInterval: 5_000,
          distanceInterval: 10,
        },
        (loc) => applyLocation(loc, false),
      )
      if (active) locationSubRef.current = subscription
      else subscription.remove()
    })().catch((err) => {
      if (!active) return
      setLiveVan(false)
      Alert.alert('Location unavailable', err instanceof Error ? err.message : 'Unable to start live van location.')
    })

    return () => {
      active = false
      locationSubRef.current?.remove()
      locationSubRef.current = null
    }
  }, [liveVan, mode])

  const activeLiveCoord = useMemo(() => {
    if (liveVan && deviceCoord) return deviceCoord
    if (externalLiveCoords) {
      return { latitude: externalLiveCoords[1], longitude: externalLiveCoords[0] }
    }
    return null
  }, [liveVan, deviceCoord, externalLiveCoords])

  const routeCoords = useMemo(() => {
    const pts = route && route.length > 1 ? route : [origin, ...days.map((d) => d.center)]
    return pts.map(([longitude, latitude]) => ({ latitude, longitude }))
  }, [days, origin, route])

  const traveled = useMemo(() => progressFraction == null ? [] : progressRoute(routeCoords, progressFraction), [routeCoords, progressFraction])
  const progressPoint = traveled.at(-1)
  const focusCoord = useMemo(() => {
    const c = days[index]?.center ?? origin
    return {
      latitude: c[1],
      longitude: c[0],
      latitudeDelta: mode === 'nearby' ? 0.12 : 12,
      longitudeDelta: mode === 'nearby' ? 0.12 : 12,
    }
  }, [days, index, mode, origin])

  const nativeMapKey = Platform.OS === 'ios'
    ? itineraryMapKey(mode, index, places, radar, Boolean(activeLiveCoord), {
        dayMarkerKeys: days.map((day, dayIndex) => day.city + dayIndex),
        routePolyline: mode === 'route' && routeCoords.length > 1,
        progressPolyline: mode === 'route' && traveled.length > 1,
        progressMarker: mode === 'route' && !activeLiveCoord && Boolean(progressPoint),
        vanMarker: Boolean(activeLiveCoord) || (mode === 'route' && !progressPoint && animateVan),
      })
    : undefined

  const focusMap = React.useCallback(() => {
    if (mode === 'route' && routeCoords.length > 1) {
      mapRef.current?.fitToCoordinates(routeCoords, {
        edgePadding: { top: 48, right: 40, bottom: 48, left: 40 },
        animated: animateCameraRef.current,
      })
      return
    }
    if (mode === 'nearby') {
      const nearbyCoords = places
        .filter((p): p is Place & { point: number[] } => Array.isArray(p.point) && p.point.length === 2)
        .map((p) => ({ latitude: p.point[1], longitude: p.point[0] }))
      if (nearbyCoords.length > 1) {
        mapRef.current?.fitToCoordinates(nearbyCoords, {
          edgePadding: { top: 48, right: 40, bottom: 48, left: 40 },
          animated: animateCameraRef.current,
        })
        return
      }
    }
    moveToRegion(mapRef.current, focusCoord, animateCameraRef.current)
  }, [focusCoord, mode, places, routeCoords])

  useEffect(focusMap, [focusMap])

  return (
    <View style={[styles.atlas, { backgroundColor: colors.atlasBg }]}>
      <MapView
        key={nativeMapKey}
        {...(nativeMapKey ? { onMapReady: focusMap } : {})}
        ref={mapRef}
        style={StyleSheet.absoluteFill}
        initialRegion={focusCoord}
        onRegionChangeComplete={() => {
          mapRef.current?.getCamera().then((camera) => setHeading(camera.heading)).catch(() => {})
        }}
      >
        <UrlTile
          urlTemplate="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
          maximumZ={19}
          flipY={false}
        />
        {radar && (
          <UrlTile
            urlTemplate="https://mesonet.agron.iastate.edu/cache/tile.py/1.0.0/nexrad-n0q-900913/{z}/{x}/{y}.png"
            maximumZ={12}
            opacity={0.65}
            zIndex={2}
          />
        )}

        {mode === 'route' && routeCoords.length > 1 && (
          <Polyline
            coordinates={routeCoords}
            strokeColor={progressPoint ? '#928e83' : '#ac4023'}
            strokeWidth={3.5}
            lineDashPattern={route ? undefined : [5, 6]}
          />
        )}

        {mode === 'route' && traveled.length > 1 && (
          <Polyline coordinates={traveled} strokeColor="#ac4023" strokeWidth={4} />
        )}
        {mode === 'route' && !activeLiveCoord && progressPoint && (
          <Marker coordinate={progressPoint} anchor={{x:0.5,y:0.5}} title="Estimated route position">
            <NV200RoofMarker angle={-heading} />
          </Marker>
        )}

        {mode === 'route' &&
          days.map((d, i) => {
            const here = i === index
            return (
              <Marker
                key={d.city + i}
                coordinate={{ latitude: d.center[1], longitude: d.center[0] }}
                title={d.city}
                onPress={() => onSelectDay?.(i)}
              >
                <View
                  style={[
                    styles.pin,
                    here ? styles.pinHere : styles.pinCity,
                    { backgroundColor: here ? colors.pinHere : colors.selected },
                  ]}
                >
                  {here && <Bus size={16} color="#ffffff" />}
                </View>
              </Marker>
            )
          })}

        {mode === 'nearby' &&
          places.map((p, i) => {
            if (!p.point) return null
            const Icon = p.kind === 'trail' ? Bike : p.kind === 'event' ? Music2 : MapPin
            const bg =
              p.kind === 'trail'
                ? colors.pinTrail
                : p.kind === 'event'
                  ? colors.pinEvent
                  : colors.selected
            return (
              <Marker
                key={p.name + i}
                coordinate={{ latitude: p.point[1], longitude: p.point[0] }}
                title={p.name}
                onPress={() => onSelectPlace?.(i)}
              >
                <View style={[styles.pin, { backgroundColor: bg }]}>
                  <Icon size={16} color="#ffffff" />
                </View>
              </Marker>
            )
          })}

        {activeLiveCoord ? (
          <Marker coordinate={activeLiveCoord} anchor={{ x: 0.5, y: 0.5 }} title="Van (Live)">
            <NV200RoofMarker angle={(deviceHeading ?? 0) - heading} />
          </Marker>
        ) : (
          mode === 'route' &&
          !progressPoint && animateVan && <MovingVan coords={routeCoords} heading={heading} paused={vanPaused} />
        )}
      </MapView>

      <View style={[styles.mapOptions, { backgroundColor: colors.surface }]}>
        {(['route', 'nearby'] as const).map((m) => {
          const active = mode === m
          const Icon = m === 'route' ? Route : Compass
          return (
            <TouchableOpacity
              key={m}
              onPress={() => setMode(m)}
              style={[styles.optionBtn, active && { backgroundColor: colors.hover }]}
            >
              <Icon size={14} color={active ? colors.rust : colors.dim} />
              <Text
                style={[
                  styles.optionText,
                  { color: active ? colors.rust : colors.dim, fontFamily: fonts.body },
                ]}
              >
                {m === 'route' ? 'Route' : 'Nearby'}
              </Text>
            </TouchableOpacity>
          )
        })}
        <TouchableOpacity
          onPress={() => setRadar((r) => !r)}
          style={[styles.optionBtn, radar && { backgroundColor: colors.hover }]}
        >
          <Radar size={14} color={radar ? colors.rust : colors.dim} />
          <Text
            style={[
              styles.optionText,
              { color: radar ? colors.rust : colors.dim, fontFamily: fonts.body },
            ]}
          >
            Radar
          </Text>
        </TouchableOpacity>
      </View>

      <View style={styles.rightControls}>
        <TouchableOpacity
          onPress={() => setLiveVan((v) => !v)}
          accessibilityLabel={liveVan ? 'Stop live van location' : 'Use live device location for van'}
          style={[
            styles.vanToggle,
            { backgroundColor: liveVan ? colors.rust : colors.surface },
          ]}
        >
          <LocateFixed size={16} color={liveVan ? '#ffffff' : colors.ink} />
        </TouchableOpacity>

        {mode === 'route' && !progressPoint && animateVan && !activeLiveCoord && !reduceMotion && (
          <TouchableOpacity
            onPress={() => setVanPaused((p) => !p)}
            accessibilityLabel={vanPaused ? 'Play van animation' : 'Pause van animation'}
            style={[styles.vanToggle, { backgroundColor: colors.surface }]}
          >
            {vanPaused ? (
              <Play size={16} color={colors.ink} />
            ) : (
              <Pause size={16} color={colors.ink} />
            )}
          </TouchableOpacity>
        )}
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  atlas: {
    height: 280,
    borderRadius: 16,
    overflow: 'hidden',
    position: 'relative',
  },
  pin: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 2.5,
    borderColor: '#ffffff',
    alignItems: 'center',
    justifyContent: 'center',
  },
  pinCity: {
    width: 14,
    height: 14,
    borderRadius: 7,
  },
  pinHere: {
    width: 38,
    height: 38,
    borderRadius: 19,
  },
  mapOptions: {
    position: 'absolute',
    top: 12,
    left: 12,
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 12,
    padding: 4,
    gap: 2,
    shadowColor: '#000',
    shadowOpacity: 0.14,
    shadowRadius: 6,
    elevation: 3,
  },
  optionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 9,
  },
  optionText: {
    fontSize: 13,
    fontWeight: '700',
  },
  rightControls: {
    position: 'absolute',
    top: 12,
    right: 12,
    flexDirection: 'row',
    gap: 8,
  },
  vanToggle: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.14,
    shadowRadius: 6,
    elevation: 3,
  },
})
