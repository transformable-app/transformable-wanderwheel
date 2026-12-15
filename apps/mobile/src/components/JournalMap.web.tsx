import React, { useState } from 'react'
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { Compass, Radar, Route } from 'lucide-react-native'
import { useTheme } from '@/theme/ThemeProvider'
import { fonts } from '@/theme/tokens'

type Place = { name: string; point?: number[]; kind: string }

type Props = {
  days: { city: string; center: number[] }[]
  index: number
  places: Place[]
  origin: number[]
  route?: number[][]
  animateVan?: boolean
  liveCoords?: [number, number] | null
  onSelectDay?: (i: number) => void
  onSelectPlace?: (i: number) => void
}

export function JournalMap({ days, index }: Props) {
  const { colors } = useTheme()
  const [mode, setMode] = useState<'route' | 'nearby'>('route')
  const [radar, setRadar] = useState(false)
  const current = days[index] ?? days[0]

  return (
    <View style={[styles.atlas, { backgroundColor: colors.atlasBg, borderColor: colors.rule }]}>
      <View style={[styles.mapOptions, { backgroundColor: colors.surface }]}>
        {(['route', 'nearby'] as const).map((m) => {
          const active = mode === m
          const Icon = m === 'route' ? Route : Compass
          return (
            <TouchableOpacity
              key={m}
              onPress={() => setMode(m)}
              style={[styles.optionBtn, active && { backgroundColor: colors.hover }]}
            >
              <Icon size={14} color={active ? colors.rust : colors.dim} />
              <Text
                style={[
                  styles.optionText,
                  { color: active ? colors.rust : colors.dim, fontFamily: fonts.body },
                ]}
              >
                {m === 'route' ? 'Route' : 'Nearby'}
              </Text>
            </TouchableOpacity>
          )
        })}
        <TouchableOpacity
          onPress={() => setRadar((r) => !r)}
          style={[styles.optionBtn, radar && { backgroundColor: colors.hover }]}
        >
          <Radar size={14} color={radar ? colors.rust : colors.dim} />
          <Text
            style={[
              styles.optionText,
              { color: radar ? colors.rust : colors.dim, fontFamily: fonts.body },
            ]}
          >
            Radar
          </Text>
        </TouchableOpacity>
      </View>

      <View style={styles.center}>
        <Text style={[styles.city, { color: colors.ink, fontFamily: fonts.display }]}>
          {current.city}
        </Text>
        <Text style={[styles.meta, { color: colors.dim, fontFamily: fonts.body }]}>
          Native map (`react-native-maps`) renders on iOS & Android.
        </Text>
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  atlas: {
    height: 280,
    borderRadius: 16,
    borderWidth: 1,
    overflow: 'hidden',
    position: 'relative',
    justifyContent: 'center',
    alignItems: 'center',
  },
  mapOptions: {
    position: 'absolute',
    top: 12,
    left: 12,
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 12,
    padding: 4,
    gap: 2,
  },
  optionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 9,
  },
  optionText: {
    fontSize: 13,
    fontWeight: '700',
  },
  center: {
    alignItems: 'center',
    paddingHorizontal: 24,
  },
  city: {
    fontSize: 22,
    fontWeight: '600',
  },
  meta: {
    fontSize: 13,
    marginTop: 6,
    textAlign: 'center',
  },
})
