import React from 'react'
import { useFocusEffect } from 'expo-router'
import {
  RefreshControl,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native'
import {
  Bike,
  Cloud,
  CloudDrizzle,
  CloudFog,
  CloudLightning,
  CloudRain,
  Gauge,
  MapPin,
  Moon,
  Plus,
  Snowflake,
  Sun,
} from 'lucide-react-native'
import { useTheme } from '@/theme/ThemeProvider'
import { fonts } from '@/theme/tokens'
import { useSession } from '@/auth/AuthProvider'
import { useTrip } from '@/lib/TripContext'
import { useWeather } from '@/lib/useWeather'
import { WanderwheelMark } from '@/components/WanderwheelMark'
import { Poster } from '@/components/Poster'
import { DayStrip } from '@/components/DayStrip'
import { TimelineEntry } from '@/components/TimelineEntry'
import { JournalMap } from '@/components/JournalMap'
import { OfflineBanner } from '@/components/OfflineBanner'
import { TripModals, type TripModalState } from '@/components/TripModals'
import {
  TripManagementModals,
  type TripManagementModalKind,
} from '@/components/TripManagementModals'
import { headerScenery, landscape } from '@web/components/Journal/scene'

export default function TodayScreen() {
  const [visit, replay] = React.useReducer((value: number) => value + 1, 0)
  const [modal, setModal] = React.useState<TripModalState>(null)
  const [tripModal, setTripModal] = React.useState<TripManagementModalKind | null>(null)
  useFocusEffect(React.useCallback(() => { replay() }, []))
  const { mode, colors, toggle } = useTheme()
  const { session, token, isDemoMode } = useSession()
  const {
    tripId,
    trips,
    title,
    origin,
    days,
    route,
    dayIndex,
    setDayIndex,
    timeline,
    plannedDistanceM,
    traveledDistanceM,
    progress, tracking, trackingError, locationPermissionNeeded, resumeProgressTracking, myRole,
    refresh,
    isSyncing,
    canEdit,
    isDemo,
  } = useTrip()
  const showCreateTrip = Boolean(
    session && token && !isDemoMode && !isDemo && !tripId && trips.length === 0,
  )
  const settings = progress?.progressSettings
  const automatic = settings && settings.mode !== 'manual'
  const estimated = settings?.mode === 'schedule' && settings.autoUpdateDistance
  const fraction = automatic && plannedDistanceM > 0 ? Math.min(1, traveledDistanceM / plannedDistanceM) : undefined
  const progressIndex = days.findIndex(day => day.id === progress?.currentDayId)
  const nextDay = days.slice(Math.max(0, progressIndex)).find(day => !progress?.arrivedDayIds?.includes(day.id))
  const progressLabel = progress?.status === 'completed' ? 'Completed' : progress?.status === 'archived' ? 'Archived'
    : settings?.paused ? 'Paused' : settings?.mode === 'schedule' ? 'Schedule'
    : tracking ? 'GPS tracking' : myRole === 'owner' ? 'GPS idle' : 'GPS'
  const milesTraveled = Math.round(traveledDistanceM / 1609.344).toLocaleString('en-US')
  const milesToGo = Math.max(
    0,
    Math.round((plannedDistanceM - traveledDistanceM) / 1609.344),
  ).toLocaleString('en-US')
  const currentDay = days[dayIndex] ?? days[0]
  const startDate = days[0]?.date
  const startLabel = React.useMemo(() => {
    if (!startDate) return null
    const parsed = new Date(`${startDate}T00:00:00Z`)
    if (Number.isNaN(parsed.getTime())) return `Starts ${startDate}`
    const formatted = parsed.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      timeZone: 'UTC',
    })
    const today = new Date().toISOString().slice(0, 10)
    if (startDate === today) return `Starts today`
    return startDate > today ? `Starts ${formatted}` : `Started ${formatted}`
  }, [startDate])
  const eventTime = (item: (typeof timeline)[number]) => {
    // Parse instants instead of comparing ISO strings, which may contain
    // different UTC offsets and therefore sort incorrectly as plain text.
    const value = Date.parse(item.visitedAt || item.scheduledAt || item.startedAt || '')
    return Number.isFinite(value) ? value : Number.MAX_SAFE_INTEGER
  }
  const chronological = (a: (typeof timeline)[number], b: (typeof timeline)[number]) =>
    eventTime(a) - eventTime(b) || a.id.localeCompare(b.id)
  const schedule = timeline
    .filter((item) => (!item.dayId || item.dayId === currentDay.id) && item.kind !== 'ride')
    .sort(chronological)
  const todayJournal = timeline
    .filter((item) => !item.dayId || item.dayId === currentDay.id)
    .sort(chronological)
  const firstVisit = schedule.find(
    (item) => !/^(Gas ·|Scenic break ·|Explore )/.test(item.name),
  )
  const dayLabel = firstVisit
    ? `Day ${dayIndex + 1} via ${firstVisit.name}`
    : currentDay.label
  const focus = schedule[0]
  const point =
    focus?.point?.length === 2 && focus.point.every(Number.isFinite)
      ? focus.point
      : currentDay.center
  const { scene, variation } = landscape(currentDay.city, point, focus?.name)
  const onRefresh = React.useCallback(() => {
    // Remount the poster so the bike animation replays while data re-syncs.
    replay()
    void refresh()
  }, [replay, refresh])
  const { weather, sky } = useWeather(point)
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
      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={
          <RefreshControl
            refreshing={isSyncing}
            onRefresh={onRefresh}
            tintColor={colors.rust}
            colors={[colors.rust]}
          />
        }
      >
        {/* Masthead */}
        <View style={styles.mast}>
          <View style={styles.logoRow}>
            <WanderwheelMark size={36} />
            <Text
              numberOfLines={1}
              adjustsFontSizeToFit
              style={[styles.logoText, { color: colors.ink, fontFamily: fonts.display }]}
            >
              Wanderwheel
            </Text>
          </View>
          <View style={styles.mastActions}>
            {canEdit && tripId && !isDemo && !isDemoMode && (
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel="Update progress"
                onPress={() => setTripModal('trip-progress')}
                style={[styles.themeBtn, { borderColor: colors.rule }]}
              >
                <Gauge size={18} color={colors.rust} />
              </TouchableOpacity>
            )}
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel={mode === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              onPress={toggle}
              style={[styles.themeBtn, { borderColor: colors.rule }]}
            >
              {mode === 'dark' ? <Sun size={18} color={colors.rust} /> : <Moon size={18} color={colors.dim} />}
            </TouchableOpacity>
          </View>
        </View>

        <OfflineBanner />

        {showCreateTrip && (
          <View style={styles.createTripContainer}>
            <TouchableOpacity
              accessibilityRole="button"
              onPress={() => setTripModal('new-trip')}
              style={[styles.createTripBtn, { backgroundColor: colors.rust }]}
            >
              <Plus size={18} color="#ffffff" />
              <Text style={[styles.actionLabel, { color: '#ffffff', fontFamily: fonts.body }]}>
                Create trip
              </Text>
            </TouchableOpacity>
          </View>
        )}

        {/* Hero Poster */}
        <View style={[styles.hero, { backgroundColor: colors.hero }]}>
          <Poster
            key={visit}
            scene={scene}
            scenery={headerScenery(currentDay.city, focus?.name, currentDay.scenery)}
            variation={variation}
            night={sky?.night ?? mode === 'dark'}
            kind={sky?.kind ?? 'clear'}
            height={176}
          />
          <View style={styles.heroOverlay}>
            <Text style={[styles.heroKicker, { color: colors.rust, fontFamily: fonts.body }]}>
              DAY {dayIndex + 1} OF {days.length} · {title.toUpperCase()}
              {startLabel ? ` · ${startLabel.toUpperCase()}` : ''}
            </Text>
            <Text style={[styles.heroTitle, { color: colors.ink, fontFamily: fonts.display }]}>
              {dayLabel ?? currentDay.city}
            </Text>
            <View style={styles.weatherRow}>
              <WeatherIcon size={13} color={colors.dim} />
              <Text style={[styles.heroSub, { color: colors.dim, fontFamily: fonts.body }]}>
                {focus?.name || currentDay.city} · {currentDay.date}
                {weather ? ` · ${weather.temp}°F · ${weather.kind}` : ''}
              </Text>
            </View>
            <Text style={[styles.heroSub, { color: colors.dim, fontFamily: fonts.body }]}>
              {milesTraveled} {estimated ? 'estimated miles' : 'miles traveled'} · {milesToGo} to go
            </Text>
            {automatic && <>
              <Text style={[styles.heroSub, {color: colors.ink, fontFamily: fonts.body}]}>
                {progressLabel}{fraction != null ? ' · ' + Math.round(fraction * 100) + '%' : ''}
                {progress?.progressUpdatedAt ? ' · Updated ' + new Date(progress.progressUpdatedAt).toLocaleString() : ''}
              </Text>
              {fraction != null && <View style={{height:5,backgroundColor:colors.rule,borderRadius:3,marginVertical:6}}>
                <View style={{height:5,width:`${fraction*100}%`,backgroundColor:colors.ink,borderRadius:3}}/>
              </View>}
              {progress?.arrivedDayIds?.includes(currentDay.id) && <Text style={{color:colors.ink}}>Arrived · {currentDay.city}</Text>}
              {nextDay && progress?.status !== 'completed' && progress?.status !== 'archived' && <Text style={{color:colors.dim}}>Next · {nextDay.label || nextDay.city}</Text>}
              {myRole === 'owner' && settings?.mode === 'gps' && !settings.paused && progress?.status !== 'completed' && progress?.status !== 'archived' && <>
                {trackingError && <Text accessibilityRole="alert" style={{color:colors.ink}}>{trackingError}</Text>}
                {locationPermissionNeeded && <TouchableOpacity
                  accessibilityRole="button"
                  onPress={resumeProgressTracking}
                  style={{alignSelf:'flex-start', paddingVertical:8}}
                ><Text style={{color:colors.ink, textDecorationLine:'underline'}}>{tracking ? 'Allow background location' : 'Enable GPS tracking'}</Text></TouchableOpacity>}
              </>}
            </>}
          </View>
        </View>

        {/* Day Strip */}
        <DayStrip days={days} selectedIndex={dayIndex} onSelect={setDayIndex} />

        {/* Quick Actions */}
        {canEdit && (
          <View style={styles.actions}>
            <TouchableOpacity
              onPress={() => setModal({ kind: 'add-stop' })}
              style={[styles.actionBtn, { backgroundColor: colors.rust }]}
            >
              <Plus size={18} color="#ffffff" />
              <Text style={[styles.actionLabel, { color: '#ffffff', fontFamily: fonts.body }]}>
                Add Stop
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => setModal({ kind: 'log-ride' })}
              style={[
                styles.actionBtn,
                { backgroundColor: colors.surface, borderColor: colors.rule, borderWidth: 1 },
              ]}
            >
              <Bike size={18} color={colors.rust} />
              <Text style={[styles.actionLabel, { color: colors.ink, fontFamily: fonts.body }]}>
                Log Ride
              </Text>
            </TouchableOpacity>
          </View>
        )}

        {/* Timeline */}
        <View style={styles.section}>
          <Text style={[styles.sectionTitle, { color: colors.ink, fontFamily: fonts.display }]}>
            Today’s Journal
          </Text>
          {todayJournal.map((item, i) => (
            <TimelineEntry
              key={item.id}
              item={item}
              showConnector={i > 0}
              onPress={() => setModal({ kind: 'details', item })}
            />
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
            route={route}
            progressFraction={fraction}
            onSelectDay={setDayIndex}
            onSelectPlace={(i) => {
              const item = timeline[i]
              if (item) setModal({ kind: 'details', item })
            }}
          />
        </View>
      </ScrollView>
      <TripModals modal={modal} onChangeModal={setModal} />
      <TripManagementModals modal={tripModal} onClose={() => setTripModal(null)} />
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
  logoRow: { flexShrink: 1, marginRight: 8, flexDirection: 'row', alignItems: 'center', gap: 8 },
  mastActions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  weatherRow: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 2 },
  logoText: { flexShrink: 1, fontSize: 24, fontWeight: '700', letterSpacing: -0.9 },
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
  createTripContainer: {
    paddingHorizontal: 16,
    marginBottom: 16,
  },
  createTripBtn: {
    minHeight: 48,
    borderRadius: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginHorizontal: 16,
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
