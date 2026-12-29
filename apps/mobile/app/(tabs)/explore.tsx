import React, { useEffect, useMemo, useRef, useState } from 'react'
import {
  ActivityIndicator,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native'
import { Bike, Compass, Fuel, MapPin, Music2, Sparkles, Tent } from 'lucide-react-native'
import { useTheme } from '@/theme/ThemeProvider'
import { fonts } from '@/theme/tokens'
import { useTrip, type TripDay } from '@/lib/TripContext'
import { useSession } from '@/auth/AuthProvider'
import { useServer } from '@/config/ServerProvider'
import { createApiClient } from '@/lib/api'
import { MobileError } from '@web/lib/wanderwheel/client'
import { OfflineBanner } from '@/components/OfflineBanner'
import {
  TripManagementModals,
  type TripManagementModalKind,
} from '@/components/TripManagementModals'
import type { DemoDiscovery } from '@web/lib/wanderwheel/demoTrip'

const CATEGORIES = [
  { id: 'nearby', label: 'Nearby', icon: Compass },
  { id: 'trails', label: 'Trails', icon: Bike },
  { id: 'fuel', label: 'Utilities & Fuel', icon: Fuel },
  { id: 'ai', label: 'All Picks', icon: Sparkles },
] as const

type Category = (typeof CATEGORIES)[number]['id']
type ExploreItem = {
  id: string
  name: string
  kind: string
  point?: [number, number]
  miles?: number
  distanceM?: number | null
  summary?: string | null
  detail?: string
}
type LoadState = 'idle' | 'loading' | 'ready' | 'error'

function approxDistMiles(a: [number, number], b: [number, number]): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180
  const dLat = toRad(b[1] - a[1])
  const dLon = toRad(b[0] - a[0])
  const lat1 = toRad(a[1])
  const lat2 = toRad(b[1])
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2
  return 2 * 3958.8 * Math.asin(Math.sqrt(h))
}

function demoItems(
  discoveries: DemoDiscovery[],
  day: TripDay | null,
  category: Category,
): ExploreItem[] {
  if (!day) return []
  return discoveries
    .filter((item) => {
      if (category === 'trails') return item.kind === 'trail'
      if (category === 'fuel') return item.kind === 'utility'
      if (category === 'nearby')
        return item.kind === 'stop' || item.kind === 'camp' || item.kind === 'event'
      return true
    })
    .map((item) => ({ ...item, miles: approxDistMiles(day.center, item.point) }))
    .sort((a, b) => (a.miles ?? 0) - (b.miles ?? 0))
    .slice(0, 25)
}

export default function ExploreScreen() {
  const { colors } = useTheme()
  const { session, token, isDemoMode } = useSession()
  const { origin } = useServer()
  const { days, dayIndex, demoDiscoveries, isDemo, tripId } = useTrip()
  const [category, setCategory] = useState<Category>('nearby')
  const [items, setItems] = useState<ExploreItem[]>([])
  const [loadState, setLoadState] = useState<LoadState>('idle')
  const [loadError, setLoadError] = useState('')
  const [retryKey, setRetryKey] = useState(0)
  const [tripModal, setTripModal] = useState<TripManagementModalKind | null>(null)
  const requestId = useRef(0)
  const currentDay = days[dayIndex] ?? days[0] ?? null
  const hasLiveTrip = Boolean(!isDemo && tripId && currentDay && session && token && origin)
  const isSignedInNoTrip = Boolean(session && token && !isDemoMode && !isDemo && !tripId)

  const sampleItems = useMemo(
    () => (isDemo ? demoItems(demoDiscoveries, currentDay, category) : []),
    [isDemo, demoDiscoveries, currentDay, category],
  )

  useEffect(() => {
    const id = ++requestId.current
    let cancelled = false
    const active = () => !cancelled && requestId.current === id

    if (!hasLiveTrip || !tripId || !currentDay || !origin || !token) {
      setItems([])
      setLoadError('')
      setLoadState('idle')
      return () => {
        cancelled = true
      }
    }

    const controller = new AbortController()
    const client = createApiClient(origin, async () => token)
    setItems([])
    setLoadError('')
    setLoadState('loading')

    void (async () => {
      try {
        let next: ExploreItem[]
        if (category === 'nearby') {
          const result = await client.nearby(
            currentDay.center[0],
            currentDay.center[1],
            currentDay.date,
            currentDay.timeZone,
            'all',
            1,
          )
          next = result.docs.map((item) => ({
            ...item,
            miles: approxDistMiles(currentDay.center, item.point),
          }))
        } else if (category === 'trails') {
          const result = await client
            .trip(tripId)
            .suggestTrails(currentDay.id, { difficulty: 'any', limit: 10 }, controller.signal)
          next = result.trails.map((item) => ({
            id: item.id,
            name: item.name,
            kind: 'trail',
            point: item.point,
            miles: item.distanceFromCenterM / 1609.34,
            distanceM: item.distanceM,
            summary: item.summary,
            detail: item.matchReason || [item.difficulty, item.surface].filter(Boolean).join(' · '),
          }))
        } else if (category === 'fuel') {
          const result = await client
            .trip(tripId)
            .fuelStops({ energyMode: 'hybrid' }, controller.signal)
          next = result.targets.flatMap((target) =>
            target.stations.map((station) => ({
              id: station.placeId,
              name: station.name,
              kind:
                station.source === 'nrel' || station.connectors?.length ? 'EV charging' : 'fuel',
              point: station.point,
              detail: [
                station.address,
                `${(station.distanceFromTargetM / 1609.34).toFixed(1)} mi off route`,
              ]
                .filter(Boolean)
                .join(' · '),
              summary: station.connectors?.length
                ? `Charging · ${station.connectors.join(' / ')}`
                : undefined,
            })),
          )
        } else {
          const result = await client
            .trip(tripId)
            .suggestStops({ dayId: currentDay.id, kind: 'all', limit: 20 }, controller.signal)
          next = result.suggestions.map((item, index) => ({
            id: item.discoveryId || item.placeId || `suggestion-${index}`,
            name: item.name,
            kind: item.kind,
            point: item.point,
            miles:
              item.distanceFromCenterM === undefined
                ? undefined
                : item.distanceFromCenterM / 1609.34,
            summary: item.summary,
            detail:
              item.address || (item.rating ? `Rated ${item.rating.toFixed(1)} / 5` : undefined),
          }))
        }
        if (active()) {
          setItems(next)
          setLoadState('ready')
        }
      } catch (error) {
        if (!active() || controller.signal.aborted) return
        setItems([])
        const message = error instanceof Error ? error.message : ''
        setLoadError(
          error instanceof MobileError && error.code === 'ROUTE_UNAVAILABLE'
            ? 'This trip needs a route before fuel and charging stops can be found.'
            : message && !/^[A-Z_]+$/.test(message)
              ? message
              : 'Could not load discoveries. Check your connection and try again.',
        )
        setLoadState('error')
      }
    })()

    return () => {
      cancelled = true
      controller.abort()
    }
  }, [category, currentDay, hasLiveTrip, origin, retryKey, token, tripId])

  const visibleItems = isDemo ? sampleItems : items
  const loading = !isDemo && loadState === 'loading'
  const canCreateTrip = isSignedInNoTrip

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.paper }]}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <OfflineBanner />
        <Text style={[styles.kicker, { color: colors.rust, fontFamily: fonts.body }]}>
          {isSignedInNoTrip ? 'EXPLORE' : 'EXPLORE AROUND'}
        </Text>
        <Text style={[styles.title, { color: colors.ink, fontFamily: fonts.display }]}>
          {isSignedInNoTrip
            ? 'Your first trip'
            : (currentDay?.label ?? currentDay?.city ?? 'Your next adventure')}
        </Text>

        {!isSignedInNoTrip && (
          <View style={styles.pills}>
            {CATEGORIES.map(({ id, label, icon: Icon }) => {
              const active = category === id
              return (
                <TouchableOpacity
                  key={id}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                  onPress={() => setCategory(id)}
                  style={[
                    styles.pill,
                    {
                      backgroundColor: active ? colors.rust : colors.surface,
                      borderColor: active ? colors.rust : colors.rule,
                    },
                  ]}
                >
                  <Icon size={15} color={active ? '#ffffff' : colors.dim} />
                  <Text
                    style={[
                      styles.pillText,
                      { color: active ? '#ffffff' : colors.ink, fontFamily: fonts.body },
                    ]}
                  >
                    {label}
                  </Text>
                </TouchableOpacity>
              )
            })}
          </View>
        )}

        {isSignedInNoTrip ? (
          <View
            style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.rule }]}
          >
            <Text style={[styles.cardTitle, { color: colors.ink, fontFamily: fonts.body }]}>
              Create a trip to explore
            </Text>
            <Text style={[styles.cardBody, { color: colors.dim, fontFamily: fonts.body }]}>
              Your account doesn’t have a trip yet. Add one to find nearby places, trails, fuel and
              personalized picks along your route.
            </Text>
            <TouchableOpacity
              accessibilityRole="button"
              onPress={() => setTripModal('new-trip')}
              style={[styles.actionButton, { backgroundColor: colors.rust }]}
            >
              <Text style={[styles.actionText, { color: '#ffffff', fontFamily: fonts.body }]}>
                Create a trip
              </Text>
            </TouchableOpacity>
          </View>
        ) : !isDemo && !currentDay ? (
          <EmptyCard
            title="Choose a trip day"
            body="Select a day with a location to see discoveries around it."
            colors={colors}
          />
        ) : loading ? (
          <View
            style={[
              styles.card,
              styles.messageCard,
              { backgroundColor: colors.surface, borderColor: colors.rule },
            ]}
          >
            <ActivityIndicator color={colors.rust} />
            <Text style={[styles.cardBody, { color: colors.dim, fontFamily: fonts.body }]}>
              Finding{' '}
              {category === 'ai'
                ? 'picks'
                : category === 'fuel'
                  ? 'fuel and charging stops'
                  : category}
              …
            </Text>
          </View>
        ) : !isDemo && loadState === 'error' ? (
          <View
            style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.rule }]}
          >
            <Text style={[styles.cardTitle, { color: colors.ink, fontFamily: fonts.body }]}>
              Couldn’t load {category === 'ai' ? 'picks' : category}
            </Text>
            <Text style={[styles.cardBody, { color: colors.dim, fontFamily: fonts.body }]}>
              {loadError}
            </Text>
            <TouchableOpacity
              accessibilityRole="button"
              onPress={() => setRetryKey((key) => key + 1)}
              style={[styles.actionButton, { backgroundColor: colors.rust }]}
            >
              <Text style={[styles.actionText, { color: '#ffffff', fontFamily: fonts.body }]}>
                Try again
              </Text>
            </TouchableOpacity>
          </View>
        ) : visibleItems.length > 0 ? (
          <View style={styles.list}>
            {visibleItems.map((item) => {
              const Icon =
                item.kind === 'trail'
                  ? Bike
                  : item.kind === 'event'
                    ? Music2
                    : item.kind === 'camp'
                      ? Tent
                      : item.kind === 'utility' ||
                          item.kind === 'fuel' ||
                          item.kind === 'EV charging'
                        ? Fuel
                        : MapPin
              return (
                <View
                  key={item.id}
                  style={[
                    styles.card,
                    { backgroundColor: colors.surface, borderColor: colors.rule },
                  ]}
                >
                  <View style={styles.cardHeader}>
                    <Icon size={16} color={colors.rust} />
                    <Text style={[styles.cardTitle, { color: colors.ink, fontFamily: fonts.body }]}>
                      {item.name}
                    </Text>
                  </View>
                  <Text style={[styles.cardMeta, { color: colors.dim, fontFamily: fonts.body }]}>
                    {item.kind.toUpperCase()}
                    {item.miles !== undefined
                      ? ` · ${item.miles.toFixed(1)} mi from ${currentDay?.city}`
                      : ''}
                    {item.distanceM ? ` · ${(item.distanceM / 1609.34).toFixed(1)} mi trail` : ''}
                  </Text>
                  {item.detail ? (
                    <Text style={[styles.cardBody, { color: colors.dim, fontFamily: fonts.body }]}>
                      {item.detail}
                    </Text>
                  ) : null}
                  {item.summary ? (
                    <Text style={[styles.cardBody, { color: colors.dim, fontFamily: fonts.body }]}>
                      {item.summary}
                    </Text>
                  ) : null}
                </View>
              )
            })}
          </View>
        ) : (
          <EmptyCard
            title={
              category === 'nearby'
                ? `Nearby in ${currentDay?.city ?? 'this area'}`
                : category === 'trails'
                  ? 'Recommended Bike Trails'
                  : category === 'fuel'
                    ? 'Fuel & EV Charging Stops'
                    : 'All Picks'
            }
            body={
              isDemo
                ? 'No sample discoveries are available for this category and day.'
                : category === 'fuel'
                  ? 'No fuel or charging stops were found along this trip route.'
                  : 'No discoveries were found for this day. Try another day or category.'
            }
            colors={colors}
          />
        )}
      </ScrollView>
      {canCreateTrip && (
        <TripManagementModals modal={tripModal} onClose={() => setTripModal(null)} />
      )}
    </SafeAreaView>
  )
}

function EmptyCard({
  title,
  body,
  colors,
}: {
  title: string
  body: string
  colors: ReturnType<typeof useTheme>['colors']
}) {
  return (
    <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.rule }]}>
      <Text style={[styles.cardTitle, { color: colors.ink, fontFamily: fonts.body }]}>{title}</Text>
      <Text style={[styles.cardBody, { color: colors.dim, fontFamily: fonts.body }]}>{body}</Text>
    </View>
  )
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { padding: 16, paddingBottom: 36 },
  kicker: { fontSize: 11, fontWeight: '800', letterSpacing: 1.2 },
  title: { fontSize: 30, fontWeight: '600', letterSpacing: -1, marginTop: 4, marginBottom: 16 },
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 20 },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
  },
  pillText: { fontSize: 13, fontWeight: '700' },
  list: { gap: 10 },
  card: { padding: 16, borderRadius: 16, borderWidth: 1, gap: 6 },
  messageCard: { alignItems: 'center', paddingVertical: 28 },
  cardHeader: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  cardTitle: { flex: 1, fontSize: 16, fontWeight: '700' },
  cardMeta: { fontSize: 12, fontWeight: '600' },
  cardBody: { fontSize: 14, lineHeight: 20 },
  actionButton: {
    alignSelf: 'flex-start',
    marginTop: 8,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  actionText: { fontSize: 14, fontWeight: '700' },
})
