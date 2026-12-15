import React from 'react'
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { Bike, CheckCircle2, ChevronRight, MapPin, Music2, Tent } from 'lucide-react-native'
import { useTheme } from '@/theme/ThemeProvider'
import { fonts } from '@/theme/tokens'

export type TimelineItem = {
  id: string
  dayId?: string
  name: string
  kind: string
  scheduledAt?: string
  visitedAt?: string | null
  startedAt?: string
  note?: string | null
  distanceM?: number | null
  durationS?: number | null
  status?: string
  revision?: number
  discoveryId?: string
  point?: [number, number]
  mediaIds?: string[]
  source?: string
}

type Props = {
  item: TimelineItem
  showConnector?: boolean
  onPress?: () => void
}

export function TimelineEntry({ item, showConnector = false, onPress }: Props) {
  const { colors } = useTheme()
  const isTrailOrRide = item.kind === 'trail' || item.kind === 'ride'
  const isEvent = item.kind === 'event'
  const badgeBg = isTrailOrRide ? colors.trailBg : isEvent ? colors.eventBg : colors.stopBg
  const badgeFg = isTrailOrRide ? colors.trailFg : isEvent ? colors.eventFg : colors.stopFg
  const Icon = isTrailOrRide ? Bike : isEvent ? Music2 : item.kind === 'camp' ? Tent : MapPin

  const iso = item.visitedAt || item.scheduledAt || item.startedAt
  const timeLabel = iso
    ? new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
    : ''

  const subtitle =
    item.note ||
    (item.distanceM ? `${(item.distanceM / 1609.34).toFixed(1)} mi` : item.kind)

  return (
    <TouchableOpacity
      activeOpacity={0.75}
      onPress={onPress}
      style={styles.row}
    >
      {showConnector && (
        <View style={[styles.connector, { borderLeftColor: colors.rule }]} />
      )}
      <Text style={[styles.time, { color: colors.dim, fontFamily: fonts.body }]}>
        {timeLabel}
      </Text>
      <View style={[styles.badge, { backgroundColor: badgeBg }]}>
        <Icon size={19} color={badgeFg} />
      </View>
      <View style={styles.body}>
        <Text
          numberOfLines={1}
          style={[styles.title, { color: colors.ink, fontFamily: fonts.body }]}
        >
          {item.name}
        </Text>
        <Text
          numberOfLines={1}
          style={[styles.subtitle, { color: colors.dim, fontFamily: fonts.body }]}
        >
          {subtitle}
        </Text>
      </View>
      {item.status === 'logged' && <CheckCircle2 size={18} color={colors.done} />}
      <ChevronRight size={17} color={colors.dim} />
    </TouchableOpacity>
  )
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 14,
    paddingHorizontal: 4,
    position: 'relative',
  },
  connector: {
    position: 'absolute',
    left: 97,
    top: -12,
    height: 24,
    borderLeftWidth: 1,
    borderStyle: 'dashed',
  },
  time: {
    width: 64,
    fontSize: 13,
    fontVariant: ['tabular-nums'],
  },
  badge: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: {
    flex: 1,
    minWidth: 0,
  },
  title: {
    fontSize: 16,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
  subtitle: {
    fontSize: 13,
    marginTop: 2,
  },
})
