import React from 'react'
import { SafeAreaView, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { Swipeable } from 'react-native-gesture-handler'
import { useFocusEffect, useRouter } from 'expo-router'
import { useTheme } from '@/theme/ThemeProvider'
import { useMotion } from '@/theme/MotionProvider'
import { fonts } from '@/theme/tokens'
import { useTrip } from '@/lib/TripContext'
import { JournalMap } from '@/components/JournalMap'
import { OfflineBanner } from '@/components/OfflineBanner'
import type { TimelineItem } from '@/components/TimelineEntry'

export default function ItineraryScreen() {
  const { colors } = useTheme()
  const { animationsDisabled } = useMotion()
  const { tripId, title, origin, days, route, dayIndex, setDayIndex, timeline, previewDay } = useTrip()
  const router = useRouter()
  const scrollRef = React.useRef<ScrollView>(null)
  const previewRequestRef = React.useRef(0)
  const currentTripIdRef = React.useRef(tripId)
  const [previewIndex, setPreviewIndex] = React.useState<number | null>(null)
  const [previewPlaces, setPreviewPlaces] = React.useState<TimelineItem[]>([])
  const startDate = days[0]?.date

  React.useEffect(() => {
    if (currentTripIdRef.current === tripId) return
    currentTripIdRef.current = tripId
    previewRequestRef.current += 1
    setPreviewIndex(null)
    setPreviewPlaces([])
  }, [tripId])

  useFocusEffect(
    React.useCallback(() => {
      return () => {
        previewRequestRef.current += 1
        setPreviewIndex(null)
        setPreviewPlaces([])
      }
    }, []),
  )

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
    if (startDate === today) return `Starts today · ${formatted}`
    return startDate > today ? `Starts ${formatted}` : `Started ${formatted}`
  }, [startDate])

  const selectPreview = React.useCallback(async (index: number, scrollToMap = false) => {
    const requestId = ++previewRequestRef.current
    const selectedTripId = tripId
    setPreviewIndex(index)
    setPreviewPlaces(index === dayIndex ? timeline : [])
    if (scrollToMap) scrollRef.current?.scrollTo({ y: 0, animated: !animationsDisabled })

    if (index === dayIndex) return
    try {
      const places = await previewDay(index)
      if (requestId !== previewRequestRef.current || selectedTripId !== currentTripIdRef.current) return
      setPreviewPlaces(places)
    } catch {
      if (requestId === previewRequestRef.current && selectedTripId === currentTripIdRef.current) {
        setPreviewPlaces([])
      }
    }
  }, [animationsDisabled, dayIndex, previewDay, timeline, tripId])

  const openInToday = React.useCallback((index: number) => {
    previewRequestRef.current += 1
    setPreviewIndex(null)
    setPreviewPlaces([])
    setDayIndex(index)
    router.push('/')
  }, [router, setDayIndex])

  const renderRightAction = (index: number) => (
    <TouchableOpacity
      accessibilityRole="button"
      accessibilityLabel={`Open day ${index + 1} in Today`}
      onPress={() => openInToday(index)}
      style={[styles.swipeAction, { backgroundColor: colors.rust }]}
    >
      <Text style={[styles.swipeActionText, { color: '#ffffff', fontFamily: fonts.body }]}>Open in Today</Text>
    </TouchableOpacity>
  )

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.paper }]}>
      <ScrollView ref={scrollRef} contentContainerStyle={styles.scroll}>
        <OfflineBanner />
        <View style={styles.header}>
          <Text style={[styles.kicker, { color: colors.rust, fontFamily: fonts.body }]}>TRIP ITINERARY</Text>
          <Text style={[styles.title, { color: colors.ink, fontFamily: fonts.display }]}>{title}</Text>
          {startLabel && (
            <Text style={[styles.startDate, { color: colors.dim, fontFamily: fonts.body }]}>
              {startLabel} · {days.length} {days.length === 1 ? 'day' : 'days'}
            </Text>
          )}
        </View>

        <View style={styles.mapWrap}>
          <JournalMap
            days={days}
            index={previewIndex ?? dayIndex}
            places={previewIndex == null ? timeline : previewPlaces}
            origin={origin}
            route={route}
            onSelectDay={(index) => { void selectPreview(index) }}
          />
          {previewIndex != null && (
            <View style={[styles.previewActionWrap, { backgroundColor: colors.paper }]}>
              <Text
                accessibilityLiveRegion="polite"
                style={[styles.previewLabel, { color: colors.ink, fontFamily: fonts.body }]}
              >
                Previewing day {previewIndex + 1}: {days[previewIndex]?.label ?? days[previewIndex]?.city}
              </Text>
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel={`Open day ${previewIndex + 1} in Today`}
                onPress={() => openInToday(previewIndex)}
                style={[styles.openButton, { backgroundColor: colors.rust }]}
              >
                <Text style={[styles.openButtonText, { color: '#ffffff', fontFamily: fonts.body }]}>Open in Today</Text>
              </TouchableOpacity>
            </View>
          )}
        </View>

        <View style={styles.list}>
          {days.map((day, index) => {
            const active = (previewIndex ?? dayIndex) === index
            return (
              <Swipeable
                key={day.id}
                renderRightActions={() => renderRightAction(index)}
                overshootRight={false}
              >
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel={`Preview day ${index + 1}, ${day.label ?? day.city}`}
                  onPress={() => { void selectPreview(index, true) }}
                  style={[
                    styles.dayCard,
                    {
                      backgroundColor: active ? colors.hover : colors.surface,
                      borderColor: active ? colors.rust : colors.rule,
                    },
                  ]}
                >
                  <View style={[styles.dayNum, { backgroundColor: active ? colors.rust : colors.hero }]}>
                    <Text
                      style={[
                        styles.dayNumText,
                        { color: active ? '#ffffff' : colors.ink, fontFamily: fonts.body },
                      ]}
                    >
                      {index + 1}
                    </Text>
                  </View>
                  <View style={styles.dayBody}>
                    <Text style={[styles.dayCity, { color: colors.ink, fontFamily: fonts.body }]}>
                      {day.label ?? day.city}
                    </Text>
                    <Text style={[styles.dayMeta, { color: colors.dim, fontFamily: fonts.body }]}>
                      {day.region} · {day.date}
                    </Text>
                  </View>
                </TouchableOpacity>
              </Swipeable>
            )
          })}
        </View>
      </ScrollView>
    </SafeAreaView>
  )
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { padding: 16, paddingBottom: 36 },
  header: { marginBottom: 16 },
  kicker: { fontSize: 11, fontWeight: '800', letterSpacing: 1.2 },
  title: { fontSize: 30, fontWeight: '600', letterSpacing: -1, marginTop: 4 },
  startDate: { fontSize: 13, marginTop: 4 },
  mapWrap: { marginBottom: 20 },
  previewActionWrap: { paddingTop: 10, gap: 8 },
  previewLabel: { fontSize: 14, fontWeight: '700' },
  openButton: { alignSelf: 'flex-start', borderRadius: 10, paddingVertical: 9, paddingHorizontal: 14 },
  openButtonText: { fontSize: 14, fontWeight: '800' },
  list: { gap: 10 },
  dayCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
  },
  swipeAction: {
    minWidth: 126,
    marginBottom: 1,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  swipeActionText: { fontSize: 13, fontWeight: '800' },
  dayNum: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayNumText: { fontSize: 15, fontWeight: '800' },
  dayBody: { flex: 1 },
  dayCity: { fontSize: 16, fontWeight: '700' },
  dayMeta: { fontSize: 13, marginTop: 2 },
})
