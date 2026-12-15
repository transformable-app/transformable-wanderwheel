import React, { useState } from 'react'
import { SafeAreaView, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { Bike, Compass, Fuel, Sparkles } from 'lucide-react-native'
import { useTheme } from '@/theme/ThemeProvider'
import { fonts } from '@/theme/tokens'
import { useTrip } from '@/lib/TripContext'
import { OfflineBanner } from '@/components/OfflineBanner'

const CATEGORIES = [
  { id: 'nearby', label: 'Nearby', icon: Compass },
  { id: 'trails', label: 'Trails', icon: Bike },
  { id: 'fuel', label: 'Fuel & EV', icon: Fuel },
  { id: 'ai', label: 'AI Picks', icon: Sparkles },
] as const

export default function ExploreScreen() {
  const { colors } = useTheme()
  const { days, dayIndex } = useTrip()
  const [category, setCategory] = useState<(typeof CATEGORIES)[number]['id']>('nearby')
  const currentDay = days[dayIndex] ?? days[0]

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

        <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.rule }]}>
          <Text style={[styles.cardTitle, { color: colors.ink, fontFamily: fonts.body }]}>
            {category === 'nearby' && `Nearby in ${currentDay.city}`}
            {category === 'trails' && 'Recommended Bike Trails'}
            {category === 'fuel' && 'Fuel & EV Charging Stops'}
            {category === 'ai' && 'AI Stop Suggestions'}
          </Text>
          <Text style={[styles.cardBody, { color: colors.dim, fontFamily: fonts.body }]}>
            Connects to `/api/mobile/v1/{category === 'fuel' ? 'trips/:id/fuel-stops' : category === 'trails' ? 'trips/:id/days/:dayId/suggest-trails' : category === 'ai' ? 'trips/:id/suggest-stops' : 'nearby'}` when signed in.
          </Text>
        </View>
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
  card: {
    padding: 16,
    borderRadius: 16,
    borderWidth: 1,
  },
  cardTitle: { fontSize: 16, fontWeight: '700', marginBottom: 6 },
  cardBody: { fontSize: 14, lineHeight: 20 },
})
