import React from 'react'
import { SafeAreaView, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { useRouter } from 'expo-router'
import { useTheme } from '@/theme/ThemeProvider'
import { fonts } from '@/theme/tokens'
import { useTrip } from '@/lib/TripContext'
import { JournalMap } from '@/components/JournalMap'

export default function ItineraryScreen() {
  const { colors } = useTheme()
  const { title, origin, days, dayIndex, setDayIndex, timeline } = useTrip()
  const router = useRouter()

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.paper }]}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={styles.header}>
          <Text style={[styles.kicker, { color: colors.rust, fontFamily: fonts.body }]}>
            TRIP ITINERARY
          </Text>
          <Text style={[styles.title, { color: colors.ink, fontFamily: fonts.display }]}>
            {title}
          </Text>
        </View>

        <View style={styles.mapWrap}>
          <JournalMap
            days={days}
            index={dayIndex}
            places={timeline}
            origin={origin}
            onSelectDay={(i) => {
              setDayIndex(i)
              router.push('/')
            }}
          />
        </View>

        <View style={styles.list}>
          {days.map((day, i) => {
            const active = i === dayIndex
            return (
              <TouchableOpacity
                key={day.id}
                onPress={() => {
                  setDayIndex(i)
                  router.push('/')
                }}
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
                    {i + 1}
                  </Text>
                </View>
                <View style={styles.dayBody}>
                  <Text style={[styles.dayCity, { color: colors.ink, fontFamily: fonts.body }]}>
                    {day.city}
                  </Text>
                  <Text style={[styles.dayMeta, { color: colors.dim, fontFamily: fonts.body }]}>
                    {day.region} · {day.date}
                  </Text>
                </View>
              </TouchableOpacity>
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
  mapWrap: { marginBottom: 20 },
  list: { gap: 10 },
  dayCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
  },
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
