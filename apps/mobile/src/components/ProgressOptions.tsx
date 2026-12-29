import React from 'react'
import { Platform, Switch, Text, TouchableOpacity, View } from 'react-native'
import type { ProgressSettings } from '@web/lib/wanderwheel/schema'
import { useTheme } from '@/theme/ThemeProvider'
import { fonts } from '@/theme/tokens'

import { settingsFor } from '@web/lib/wanderwheel/progressDefaults'

export function ProgressOptions({
  value,
  onChange,
}: {
  value: ProgressSettings
  onChange: (next: ProgressSettings) => void
}) {
  const { colors } = useTheme()
  const text = { color: colors.ink, fontFamily: fonts.body }
  const gps = value.mode === 'gps'
  function toggle(key: Exclude<keyof ProgressSettings, 'mode'>, label: string) {
    return (
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: 12,
          minHeight: 44,
          paddingEnd: Platform.OS === 'ios' ? 16 : 0,
        }}
      >
        <Text style={[text, { flex: 1 }]}>{label}</Text>
        <Switch
          accessibilityLabel={label}
          value={value[key]}
          onValueChange={(enabled) => onChange({ ...value, [key]: enabled })}
        />
      </View>
    )
  }
  return (
    <View style={{ marginVertical: 16, gap: 6 }}>
      <Text style={[text, { fontSize: 17 }]}>Trip progress</Text>
      <View style={{ flexDirection: 'row', gap: 6 }}>
        {(['manual', 'schedule', 'gps'] as const).map((mode) => {
          const selected = value.mode === mode
          return (
            <TouchableOpacity
              key={mode}
              accessibilityRole="radio"
              accessibilityState={{ checked: selected }}
              onPress={() => {
                if (!selected) onChange(settingsFor(mode))
              }}
              style={{
                flex: 1,
                alignItems: 'center',
                justifyContent: 'center',
                minHeight: 44,
                borderRadius: 12,
                borderWidth: 1,
                borderColor: colors.rule,
                backgroundColor: selected ? colors.ink : colors.paper,
              }}
            >
              <Text style={[text, { color: selected ? colors.paper : colors.ink }]}>
                {mode === 'gps' ? 'GPS' : mode === 'schedule' ? 'Schedule' : 'Manual'}
              </Text>
            </TouchableOpacity>
          )
        })}
      </View>
      <Text style={[text, { color: colors.dim, lineHeight: 20 }]}>
        {gps
          ? 'Use this phone’s location for driving distance and arrivals. Followers can see progress. Live location sharing stays separate.'
          : value.mode === 'schedule'
            ? 'Estimate progress from itinerary dates. No location access needed.'
            : 'Update the day, mileage and status yourself.'}
      </Text>
      {value.mode !== 'manual' && (
        <>
          {toggle('autoAdvanceDay', 'Advance the trip day')}
          {toggle('autoUpdateDistance', gps ? 'Record miles driven' : 'Estimate miles traveled')}
          {toggle('autoUpdateStatus', 'Start trip automatically')}
          {gps && toggle('autoDetectArrivals', 'Detect arrivals')}
          {gps && !value.autoUpdateStatus && (
            <Text style={text}>Set the trip status to Active to start GPS tracking.</Text>
          )}
          {toggle(
            'autoCompleteTrip',
            gps ? 'Complete on final arrival' : 'Complete after the last day',
          )}
          {gps && toggle('backgroundTracking', 'Track in the background')}
          {toggle('paused', 'Pause automatic updates')}
        </>
      )}
    </View>
  )
}
