import React from 'react'
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { useTheme } from '@/theme/ThemeProvider'
import { fonts } from '@/theme/tokens'

export type StripDay = {
  id: string
  date: string
  city: string
}

type Props = {
  days: readonly StripDay[]
  selectedIndex: number
  onSelect: (index: number) => void
}

export function DayStrip({ days, selectedIndex, onSelect }: Props) {
  const { colors } = useTheme()
  const now = new Date()
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`

  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      style={[styles.strip, { borderBottomColor: colors.rule }]}
      contentContainerStyle={styles.content}
    >
      {days.map((day, i) => {
        const active = i === selectedIndex
        const isToday = day.date === today
        const d = new Date(day.date + 'T12:00:00Z')
        const weekday = d.toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' })
        const dayNum = d.getUTCDate()
        return (
          <TouchableOpacity
            key={day.id}
            activeOpacity={0.75}
            onPress={() => onSelect(i)}
            accessibilityRole="button"
            accessibilityState={{ selected: active }}
            style={[
              styles.pill,
              active && { backgroundColor: colors.selected },
              isToday && !active && { borderColor: colors.rust, borderWidth: 2 },
            ]}
          >
            <Text
              style={[
                styles.weekday,
                { color: active ? '#ffffff' : colors.dim, fontFamily: fonts.body },
              ]}
            >
              {weekday}
            </Text>
            <Text
              style={[
                styles.dayNum,
                { color: active ? '#ffffff' : colors.ink, fontFamily: fonts.body },
              ]}
            >
              {dayNum}
            </Text>
            {isToday && (
              <Text style={[styles.today, { color: active ? '#ffffff' : colors.rust, fontFamily: fonts.body }]}>Today</Text>
            )}
          </TouchableOpacity>
        )
      })}
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  strip: {
    borderBottomWidth: 1,
    paddingVertical: 14,
  },
  content: {
    gap: 6,
    paddingHorizontal: 16,
  },
  pill: {
    minWidth: 48,
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderRadius: 12,
    alignItems: 'center',
  },
  weekday: {
    fontSize: 11,
    letterSpacing: 0.9,
    textTransform: 'uppercase',
    fontWeight: '700',
  },
  dayNum: {
    fontSize: 20,
    fontWeight: '800',
    marginTop: 2,
  },
  today: {
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 0.4,
    textTransform: 'uppercase',
    marginTop: 2,
  },
})
