import React, { useEffect, useState } from 'react'
import { Alert, SafeAreaView, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import * as ImagePicker from 'expo-image-picker'
import { Camera, LocateFixed } from 'lucide-react-native'
import { useTheme } from '@/theme/ThemeProvider'
import { fonts } from '@/theme/tokens'
import { useTrip } from '@/lib/TripContext'
import { useLocationTracking } from '@/lib/useLocationTracking'
import { TimelineEntry } from '@/components/TimelineEntry'
import { OfflineBanner } from '@/components/OfflineBanner'
import { TripModals, type TripModalState } from '@/components/TripModals'

const FILTERS = ['All', 'Trails', 'Events', 'Stops'] as const

export default function LogbookScreen() {
  const { colors } = useTheme()
  const { timeline, canEdit } = useTrip()
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>('All')
  const [modal, setModal] = useState<TripModalState>(null)
  const { sharing: sharingLocation, coords, error: locationError, toggle: toggleLocationShare } =
    useLocationTracking()

  useEffect(() => {
    if (locationError) {
      Alert.alert('Permission needed', locationError)
    }
  }, [locationError])

  const filtered = timeline.filter((item) => {
    if (filter === 'All') return true
    if (filter === 'Trails') return item.kind === 'trail' || item.kind === 'ride'
    if (filter === 'Events') return item.kind === 'event'
    return item.kind === 'stop' || item.kind === 'camp'
  }).sort((a, b) => {
    const timestamp = (item: (typeof timeline)[number]) =>
      item.startedAt || item.scheduledAt || item.visitedAt || ''
    return timestamp(a).localeCompare(timestamp(b))
  })

  async function pickPhoto() {
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 0.85,
    })
    if (!res.canceled && res.assets[0]) {
      Alert.alert('Photo selected', 'Ready to upload via api.uploadMedia().')
    }
  }

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.paper }]}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <OfflineBanner />
        <Text style={[styles.kicker, { color: colors.rust, fontFamily: fonts.body }]}>
          TRIP LOGBOOK
        </Text>
        <Text style={[styles.title, { color: colors.ink, fontFamily: fonts.display }]}>
          Rides & Stops
        </Text>

        <View style={styles.filters}>
          {FILTERS.map((f) => {
            const active = filter === f
            return (
              <TouchableOpacity
                key={f}
                onPress={() => setFilter(f)}
                style={[
                  styles.filterBtn,
                  {
                    backgroundColor: active ? colors.rust : colors.surface,
                    borderColor: active ? colors.rust : colors.rule,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.filterText,
                    { color: active ? '#ffffff' : colors.ink, fontFamily: fonts.body },
                  ]}
                >
                  {f}
                </Text>
              </TouchableOpacity>
            )
          })}
        </View>

        {canEdit && (
          <View style={styles.nativeRow}>
            <TouchableOpacity
              onPress={pickPhoto}
              style={[
                styles.nativeBtn,
                { backgroundColor: colors.surface, borderColor: colors.rule },
              ]}
            >
              <Camera size={16} color={colors.rust} />
              <Text style={[styles.nativeText, { color: colors.ink, fontFamily: fonts.body }]}>
                Attach Photo
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={toggleLocationShare}
              style={[
                styles.nativeBtn,
                {
                  backgroundColor: sharingLocation ? colors.rust : colors.surface,
                  borderColor: sharingLocation ? colors.rust : colors.rule,
                },
              ]}
            >
              <LocateFixed size={16} color={sharingLocation ? '#ffffff' : colors.rust} />
              <Text
                style={[
                  styles.nativeText,
                  { color: sharingLocation ? '#ffffff' : colors.ink, fontFamily: fonts.body },
                ]}
              >
                {sharingLocation
                  ? coords
                    ? `Live · ${coords[1].toFixed(2)}°, ${coords[0].toFixed(2)}°`
                    : 'Sharing Live'
                  : 'Share Location'}
              </Text>
            </TouchableOpacity>
          </View>
        )}

        {filtered.map((item, i) => (
          <TimelineEntry
            key={item.id}
            item={item}
            showConnector={i > 0}
            onPress={() => setModal({ kind: 'details', item })}
          />
        ))}
      </ScrollView>
      <TripModals modal={modal} onChangeModal={setModal} />
    </SafeAreaView>
  )
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { padding: 16, paddingBottom: 36 },
  kicker: { fontSize: 11, fontWeight: '800', letterSpacing: 1.2 },
  title: { fontSize: 30, fontWeight: '600', letterSpacing: -1, marginTop: 4, marginBottom: 14 },
  filters: { flexDirection: 'row', gap: 8, marginBottom: 14 },
  filterBtn: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
  },
  filterText: { fontSize: 13, fontWeight: '700' },
  nativeRow: { flexDirection: 'row', gap: 10, marginBottom: 16 },
  nativeBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    height: 44,
    borderRadius: 10,
    borderWidth: 1,
  },
  nativeText: { fontSize: 14, fontWeight: '700' },
})
