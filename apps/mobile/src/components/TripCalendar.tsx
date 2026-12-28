import React, { useMemo, useState } from 'react'
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { useTheme } from '@/theme/ThemeProvider'
import { fonts } from '@/theme/tokens'

export type TripCalendarProps = {
  value: string
  min: string
  max: string
  onSelect: (iso: string) => void
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const DAY_MS = 24 * 60 * 60 * 1000

function parseISODate(value: string): number {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  if (!match) return Number.NaN
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const timestamp = Date.UTC(year, month - 1, day)
  const date = new Date(timestamp)
  return date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
    ? timestamp
    : Number.NaN
}

function toISODate(timestamp: number): string {
  const date = new Date(timestamp)
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}-${String(date.getUTCDate()).padStart(2, '0')}`
}

function monthIndex(timestamp: number): number {
  const date = new Date(timestamp)
  return date.getUTCFullYear() * 12 + date.getUTCMonth()
}

function monthLabel(timestamp: number): string {
  return new Date(timestamp).toLocaleDateString('en-US', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  })
}

function gridDates(timestamp: number): number[] {
  const date = new Date(timestamp)
  const year = date.getUTCFullYear()
  const month = date.getUTCMonth()
  const first = Date.UTC(year, month, 1)
  const start = first - new Date(first).getUTCDay() * DAY_MS
  const count =
    Math.ceil(
      (new Date(Date.UTC(year, month + 1, 0)).getUTCDate() + new Date(first).getUTCDay()) / 7,
    ) * 7
  return Array.from({ length: count }, (_, index) => start + index * DAY_MS)
}

export function TripCalendar({ value, min, max, onSelect }: TripCalendarProps) {
  const { colors } = useTheme()
  const selected = parseISODate(value)
  const minimum = parseISODate(min)
  const maximum = parseISODate(max)
  const initial = Number.isFinite(selected)
    ? selected
    : Number.isFinite(minimum)
      ? minimum
      : Date.now()
  const [visibleMonth, setVisibleMonth] = useState(() =>
    Date.UTC(new Date(initial).getUTCFullYear(), new Date(initial).getUTCMonth(), 1),
  )
  const firstMonth = Number.isFinite(minimum) ? monthIndex(minimum) : Number.NEGATIVE_INFINITY
  const lastMonth = Number.isFinite(maximum) ? monthIndex(maximum) : Number.POSITIVE_INFINITY
  const currentMonth = monthIndex(visibleMonth)
  const dates = useMemo(() => gridDates(visibleMonth), [visibleMonth])

  const moveMonth = (amount: number) => {
    const date = new Date(visibleMonth)
    const nextMonth = Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + amount, 1)
    setVisibleMonth(nextMonth)
  }

  return (
    <View style={[styles.container, { backgroundColor: colors.surface, borderColor: colors.rule }]}>
      <View style={styles.header}>
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel="Previous month"
          accessibilityState={{ disabled: currentMonth <= firstMonth }}
          disabled={currentMonth <= firstMonth}
          onPress={() => moveMonth(-1)}
          style={styles.navButton}
        >
          <Text
            style={[
              styles.navText,
              {
                color: currentMonth <= firstMonth ? colors.rule : colors.ink,
                fontFamily: fonts.body,
              },
            ]}
          >
            ‹
          </Text>
        </TouchableOpacity>
        <Text
          accessibilityLiveRegion="polite"
          style={[styles.month, { color: colors.ink, fontFamily: fonts.display }]}
        >
          {monthLabel(visibleMonth)}
        </Text>
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel="Next month"
          accessibilityState={{ disabled: currentMonth >= lastMonth }}
          disabled={currentMonth >= lastMonth}
          onPress={() => moveMonth(1)}
          style={styles.navButton}
        >
          <Text
            style={[
              styles.navText,
              {
                color: currentMonth >= lastMonth ? colors.rule : colors.ink,
                fontFamily: fonts.body,
              },
            ]}
          >
            ›
          </Text>
        </TouchableOpacity>
      </View>

      <View style={styles.weekRow}>
        {WEEKDAYS.map((weekday) => (
          <Text
            key={weekday}
            accessibilityRole="text"
            style={[styles.weekday, { color: colors.dim, fontFamily: fonts.body }]}
          >
            {weekday}
          </Text>
        ))}
      </View>

      <View style={styles.days}>
        {dates.map((timestamp) => {
          const iso = toISODate(timestamp)
          const inMonth = new Date(timestamp).getUTCMonth() === new Date(visibleMonth).getUTCMonth()
          const disabled =
            !Number.isFinite(minimum) ||
            !Number.isFinite(maximum) ||
            timestamp < minimum ||
            timestamp > maximum
          const isSelected = timestamp === selected
          return (
            <TouchableOpacity
              key={iso}
              accessibilityRole="button"
              accessibilityLabel={new Date(timestamp).toLocaleDateString('en-US', {
                weekday: 'long',
                month: 'long',
                day: 'numeric',
                year: 'numeric',
                timeZone: 'UTC',
              })}
              accessibilityState={{ selected: isSelected, disabled }}
              disabled={disabled}
              onPress={() => onSelect(iso)}
              style={[
                styles.day,
                isSelected && { backgroundColor: colors.selected },
                !isSelected && inMonth && { backgroundColor: colors.paper },
              ]}
            >
              <Text
                style={[
                  styles.dayText,
                  {
                    color: disabled
                      ? colors.rule
                      : isSelected
                        ? '#ffffff'
                        : inMonth
                          ? colors.ink
                          : colors.dim,
                    fontFamily: fonts.body,
                  },
                ]}
              >
                {new Date(timestamp).getUTCDate()}
              </Text>
            </TouchableOpacity>
          )
        })}
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  container: { borderWidth: 1, borderRadius: 16, padding: 12 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  navButton: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 12,
  },
  navText: { fontSize: 32, lineHeight: 36 },
  month: { fontSize: 18, fontWeight: '700' },
  weekRow: { flexDirection: 'row', marginBottom: 4 },
  weekday: { flex: 1, textAlign: 'center', fontSize: 12, fontWeight: '700', paddingVertical: 8 },
  days: { flexDirection: 'row', flexWrap: 'wrap' },
  day: {
    width: '14.2857%',
    aspectRatio: 1,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 12,
  },
  dayText: { fontSize: 15, fontWeight: '600' },
})
