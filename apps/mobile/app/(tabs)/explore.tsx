import React, { useMemo, useState } from 'react'
import { SafeAreaView, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { Bike, Compass, Fuel, MapPin, Music2, Sparkles, Tent } from 'lucide-react-native'
import { useTheme } from '@/theme/ThemeProvider'
import { fonts } from '@/theme/tokens'
import { useTrip } from '@/lib/TripContext'
import { OfflineBanner } from '@/components/OfflineBanner'

const CATEGORIES = [
  { id: 'nearby', label: 'Nearby', icon: Compass },
  { id: 'trails', label: 'Trails', icon: Bike },
  { id: 'fuel', label: 'Utilities & Fuel', icon: Fuel },
  { id: 'ai', label: 'All Picks', icon: Sparkles },
] as const

function approxDistMiles(a: [number, number], b: [number, number]): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180
  const dLat = toRad(b[1] - a[1])
  const dLon = toRad(b[0] - a[0])
  const lat1 = toRad(a[1])
  const lat2 = toRad(b[1])
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2
  return 2 * 3958.8 * Math.asin(Math.sqrt(h))
}

export default function ExploreScreen() {
  const { colors } = useTheme()
  const { days, dayIndex, demoDiscoveries, isDemo } = useTrip()
  const [category, setCategory] = useState<(typeof CATEGORIES)[number]['id']>('nearby')
  const currentDay = days[dayIndex] ?? days[0]

  const matchingDiscoveries = useMemo(() => {
    if (!demoDiscoveries.length || !currentDay) return []
    return demoDiscoveries
      .filter((d) => {
        if (category === 'trails') return d.kind === 'trail'
        if (category === 'fuel') return d.kind === 'utility'
        if (category === 'nearby') return d.kind === 'stop' || d.kind === 'camp' || d.kind === 'event'
        return true
      })
      .map((d) => ({
        ...d,
        miles: approxDistMiles(currentDay.center, d.point),
      }))
      .sort((a, b) => a.miles - b.miles)
      .slice(0, 25)
  }, [demoDiscoveries, currentDay, category])

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.paper }]}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <OfflineBanner />
        <Text style={[styles.kicker, { color: colors.rust, fontFamily: fonts.body }]}>
          EXPLORE AROUND
        </Text>
        <Text style={[styles.title, { color: colors.ink, fontFamily: fonts.display }]}>
          {currentDay.label ?? currentDay.city}
        </Text>

        <View style={styles.pills}>
          {CATEGORIES.map(({ id, label, icon: Icon }) => {
            const active = category === id
            return (
              <TouchableOpacity
                key={id}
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

        {matchingDiscoveries.length > 0 ? (
          <View style={styles.list}>
            {matchingDiscoveries.map((item) => {
              const Icon =
                item.kind === 'trail'
                  ? Bike
                  : item.kind === 'event'
                    ? Music2
                    : item.kind === 'camp'
                      ? Tent
                      : item.kind === 'utility'
                        ? Fuel
                        : MapPin
              return (
                <View
                  key={item.id}
                  style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.rule }]}
                >
                  <View style={styles.cardHeader}>
                    <Icon size={16} color={colors.rust} />
                    <Text style={[styles.cardTitle, { color: colors.ink, fontFamily: fonts.body }]}>
                      {item.name}
                    </Text>
                  </View>
                  <Text style={[styles.cardMeta, { color: colors.dim, fontFamily: fonts.body }]}>
                    {item.kind.toUpperCase()} · {item.miles.toFixed(1)} mi from {currentDay.city}
                    {item.distanceM ? ` · ${(item.distanceM / 1609.34).toFixed(1)} mi trail` : ''}
                  </Text>
                  {Boolean(item.summary) && (
                    <Text style={[styles.cardBody, { color: colors.dim, fontFamily: fonts.body }]}>
                      {item.summary}
                    </Text>
                  )}
                </View>
              )
            })}
          </View>
        ) : (
          <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.rule }]}>
            <Text style={[styles.cardTitle, { color: colors.ink, fontFamily: fonts.body }]}>
              {category === 'nearby' && `Nearby in ${currentDay.city}`}
              {category === 'trails' && 'Recommended Bike Trails'}
              {category === 'fuel' && 'Fuel & EV Charging Stops'}
              {category === 'ai' && 'AI Stop Suggestions'}
            </Text>
            <Text style={[styles.cardBody, { color: colors.dim, fontFamily: fonts.body }]}>
              {isDemo
                ? 'Connect to your Wanderwheel server to load discoveries for this trip.'
                : `Connects to /api/mobile/v1/${category === 'fuel' ? 'trips/:id/fuel-stops' : category === 'trails' ? 'trips/:id/days/:dayId/suggest-trails' : category === 'ai' ? 'trips/:id/suggest-stops' : 'nearby'} when signed in.`}
            </Text>
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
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
  card: {
    padding: 16,
    borderRadius: 16,
    borderWidth: 1,
    gap: 6,
  },
  cardHeader: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  cardTitle: { flex: 1, fontSize: 16, fontWeight: '700' },
  cardMeta: { fontSize: 12, fontWeight: '600' },
  cardBody: { fontSize: 14, lineHeight: 20 },
})
