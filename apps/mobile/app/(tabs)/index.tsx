import React from 'react'
import { useFocusEffect } from 'expo-router'
import { SafeAreaView, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import {
  Bike,
  Cloud,
  CloudDrizzle,
  CloudFog,
  CloudLightning,
  CloudRain,
  MapPin,
  Moon,
  Plus,
  Snowflake,
  Sun,
} from 'lucide-react-native'
import { useTheme } from '@/theme/ThemeProvider'
import { fonts } from '@/theme/tokens'
import { useTrip } from '@/lib/TripContext'
import { useWeather } from '@/lib/useWeather'
import { WanderwheelMark } from '@/components/WanderwheelMark'
import { Poster } from '@/components/Poster'
import { DayStrip } from '@/components/DayStrip'
import { TimelineEntry } from '@/components/TimelineEntry'
import { JournalMap } from '@/components/JournalMap'
import { landscape } from '@web/components/Journal/scene'

export default function TodayScreen() {
  const [visit, replay] = React.useReducer((value: number) => value + 1, 0)
  useFocusEffect(React.useCallback(() => { replay() }, []))
  const { mode, colors, toggle } = useTheme()
  const { title, origin, days, dayIndex, setDayIndex, timeline } = useTrip()
  const currentDay = days[dayIndex] ?? days[0]
  const { scene, variation } = landscape(currentDay.city, currentDay.center)
  const { weather, sky } = useWeather(currentDay.center)
  const WeatherIcon = weather
    ? {
        clear: weather.night ? Moon : Sun,
        cloudy: Cloud,
        fog: CloudFog,
        drizzle: CloudDrizzle,
        rain: CloudRain,
        snow: Snowflake,
        storm: CloudLightning,
      }[weather.kind]
    : MapPin

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.paper }]}>
      <ScrollView contentContainerStyle={styles.scroll}>
        {/* Masthead */}
        <View style={styles.mast}>
          <View style={styles.logoRow}>
            <WanderwheelMark size={36} />
            <Text style={[styles.logoText, { color: colors.ink, fontFamily: fonts.display }]}>
              Wanderwheel
            </Text>
          </View>
          <TouchableOpacity onPress={toggle} style={[styles.themeBtn, { borderColor: colors.rule }]}>
            {mode === 'dark' ? <Sun size={18} color={colors.rust} /> : <Moon size={18} color={colors.dim} />}
          </TouchableOpacity>
        </View>

        {/* Hero Poster */}
        <View style={[styles.hero, { backgroundColor: colors.hero }]}>
          <Poster
            key={visit}
            scene={scene}
            variation={variation}
            night={sky?.night ?? mode === 'dark'}
            kind={sky?.kind ?? 'clear'}
            height={176}
          />
          <View style={styles.heroOverlay}>
            <Text style={[styles.heroKicker, { color: colors.rust, fontFamily: fonts.body }]}>
              DAY {dayIndex + 1} OF {days.length} · {title.toUpperCase()}
            </Text>
            <Text style={[styles.heroTitle, { color: colors.ink, fontFamily: fonts.display }]}>
              {currentDay.city}
            </Text>
            <View style={styles.weatherRow}>
              <WeatherIcon size={13} color={colors.dim} />
              <Text style={[styles.heroSub, { color: colors.dim, fontFamily: fonts.body }]}>
                {currentDay.region} · {currentDay.date}
                {weather ? ` · ${weather.temp}°F · ${weather.kind}` : ''}
              </Text>
            </View>
          </View>
        </View>

        {/* Day Strip */}
        <DayStrip days={days} selectedIndex={dayIndex} onSelect={setDayIndex} />

        {/* Quick Actions */}
        <View style={styles.actions}>
          <TouchableOpacity style={[styles.actionBtn, { backgroundColor: colors.rust }]}>
            <Plus size={18} color="#ffffff" />
            <Text style={[styles.actionLabel, { color: '#ffffff', fontFamily: fonts.body }]}>
              Add Stop
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.actionBtn, { backgroundColor: colors.surface, borderColor: colors.rule, borderWidth: 1 }]}
          >
            <Bike size={18} color={colors.rust} />
            <Text style={[styles.actionLabel, { color: colors.ink, fontFamily: fonts.body }]}>
              Log Ride
            </Text>
          </TouchableOpacity>
        </View>

        {/* Timeline */}
        <View style={styles.section}>
          <Text style={[styles.sectionTitle, { color: colors.ink, fontFamily: fonts.display }]}>
            Today’s Journal
          </Text>
          {timeline.map((item, i) => (
            <TimelineEntry key={item.id} item={item} showConnector={i > 0} />
          ))}
        </View>

        {/* Map */}
        <View style={styles.section}>
          <Text style={[styles.sectionTitle, { color: colors.ink, fontFamily: fonts.display }]}>
            Route & Nearby
          </Text>
          <JournalMap
            days={days}
            index={dayIndex}
            places={timeline}
            origin={origin}
            onSelectDay={setDayIndex}
          />
        </View>
      </ScrollView>
    </SafeAreaView>
  )
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { paddingBottom: 36 },
  mast: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    height: 64,
  },
  logoRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  weatherRow: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 2 },
  logoText: { fontSize: 24, fontWeight: '700', letterSpacing: -0.9 },
  themeBtn: {
    width: 38,
    height: 38,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  hero: {
    marginHorizontal: 16,
    borderRadius: 20,
    overflow: 'hidden',
    position: 'relative',
  },
  heroOverlay: {
    padding: 16,
  },
  heroKicker: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1.2,
  },
  heroTitle: {
    fontSize: 32,
    fontWeight: '600',
    letterSpacing: -1.1,
    marginTop: 4,
  },
  heroSub: {
    fontSize: 13,
    fontWeight: '600',
    marginTop: 2,
  },
  actions: {
    flexDirection: 'row',
    gap: 12,
    paddingHorizontal: 16,
    marginTop: 16,
  },
  actionBtn: {
    flex: 1,
    height: 48,
    borderRadius: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  actionLabel: {
    fontSize: 15,
    fontWeight: '700',
  },
  section: {
    paddingHorizontal: 16,
    marginTop: 22,
  },
  sectionTitle: {
    fontSize: 24,
    fontWeight: '600',
    letterSpacing: -0.8,
    marginBottom: 8,
  },
})
