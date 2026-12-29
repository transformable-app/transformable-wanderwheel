import React, { useEffect, useRef, useState } from 'react'
import { ActivityIndicator, Alert, Text, TouchableOpacity, View } from 'react-native'
import { Bell, BellOff } from 'lucide-react-native'
import { useRouter } from 'expo-router'
import { useTheme } from '@/theme/ThemeProvider'
import { fonts } from '@/theme/tokens'
import type { TimelineItem } from './TimelineEntry'
import { getReminderAvailability, REMINDER_LEAD_OPTIONS, reminderItemKey, reminderTime } from '@/lib/reminderSchedule'
import {
  disableItemReminder,
  enableItemReminder,
  explainReminderPermission,
  getItemReminder,
} from '@/lib/reminders'

type Props = {
  scope: string | null
  tripId: string | null
  item: TimelineItem
}

export function ReminderControl({ scope, tripId, item }: Props) {
  const router = useRouter()
  const { colors } = useTheme()
  const [enabled, setEnabled] = useState(false)
  const [leadMinutes, setLeadMinutes] = useState(60)
  const [busy, setBusy] = useState(false)
  const operationId = useRef(0)
  const itemKey = tripId ? reminderItemKey(tripId, item) : ''

  useEffect(() => {
    let cancelled = false
    setEnabled(false)
    if (scope && tripId) {
      void getItemReminder(scope, tripId, item).then((reminder) => {
        if (!cancelled && reminder) {
          setEnabled(true)
          setLeadMinutes(reminder.leadMinutes)
        }
      })
    }
    return () => {
      cancelled = true
      operationId.current += 1
    }
  }, [scope, tripId, itemKey])

  const availability = getReminderAvailability(item, {
    hasScope: Boolean(scope),
    hasTrip: Boolean(tripId),
    enabled,
  })
  const { futureOptions } = availability

  async function toggle(next: boolean, nextLead = leadMinutes) {
    if (!scope || !tripId || busy) return
    const id = ++operationId.current
    const isCurrent = () => operationId.current === id
    setBusy(true)
    try {
      if (!next) {
        await disableItemReminder(scope, tripId, item)
        setEnabled(false)
        return
      }
      const selectedLead = reminderTime(item, nextLead) ? nextLead : futureOptions[0]?.minutes
      if (selectedLead === undefined) return
      const result = await enableItemReminder(scope, tripId, item, selectedLead, isCurrent)
      if (result === 'enabled') {
        setEnabled(true)
        setLeadMinutes(selectedLead)
      } else if (result === 'cancelled') {
        return
      } else if (result === 'denied' || result === 'blocked') {
        setEnabled(false)
        explainReminderPermission(result)
      } else {
        setEnabled(false)
        await disableItemReminder(scope, tripId, item)
        // There is no future time to notify for this lead time.
      }
    } catch (error) {
      operationId.current += 1
      Alert.alert('Could not update reminder', error instanceof Error ? error.message : 'Please try again.')
    } finally {
      setBusy(false)
    }
  }

  const reasonText = availability.reason === 'sign-in'
    ? 'Sign in to save reminders to your account.'
    : availability.reason === 'trip-unavailable'
      ? 'This trip is unavailable. Reopen it to manage reminders.'
      : availability.reason === 'no-time'
        ? enabled
          ? 'This item has no scheduled time. You can still turn the reminder off.'
          : 'Add a scheduled time before setting a reminder.'
      : availability.reason === 'too-soon'
        ? 'This time has passed, so there is no upcoming reminder to schedule.'
        : enabled && futureOptions.length === 0
          ? 'This reminder time has passed. You can still turn it off.'
          : 'A notification on this device.'

  return (
    <View style={{ padding: 14, minHeight: 64, borderRadius: 14, backgroundColor: colors.surface, gap: 10 }}>
      <View style={{ minHeight: 40, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        {enabled ? <Bell size={17} color={colors.rust} /> : <BellOff size={17} color={colors.dim} />}
        <View style={{ flex: 1 }}>
          <Text style={{ color: colors.ink, fontFamily: fonts.body, fontWeight: '700' }}>Reminder</Text>
          <Text style={{ color: colors.dim, fontFamily: fonts.body, fontSize: 12 }}>
            {reasonText}
          </Text>
        </View>
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel={enabled ? 'Turn off reminder' : 'Enable reminder'}
          accessibilityState={{ disabled: busy || (enabled ? !availability.canDisable : !availability.canEnable), busy }}
          disabled={busy || (enabled ? !availability.canDisable : !availability.canEnable)}
          onPress={() => void toggle(!enabled)}
          style={{ minWidth: 132, minHeight: 42, paddingHorizontal: 12, borderRadius: 12, backgroundColor: enabled ? colors.paper : colors.rust, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 7, opacity: (enabled ? availability.canDisable : availability.canEnable) ? 1 : 0.48 }}
        >
          {busy && <ActivityIndicator size="small" color={enabled ? colors.rust : colors.paper} />}
          <Text style={{ color: enabled ? colors.rust : colors.paper, fontFamily: fonts.body, fontWeight: '700', fontSize: 12 }}>
            {busy ? 'Working…' : enabled ? 'Turn off' : 'Enable reminder'}
          </Text>
        </TouchableOpacity>
      </View>
      {availability.reason === 'sign-in' && (
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel="Sign in to enable trip reminders"
          onPress={() => router.push('/(auth)/sign-in')}
          style={{ alignSelf: 'flex-start', minHeight: 40, justifyContent: 'center', paddingHorizontal: 4 }}
        >
          <Text style={{ color: colors.rust, fontFamily: fonts.body, fontWeight: '700' }}>Sign in</Text>
        </TouchableOpacity>
      )}
      {enabled && (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {REMINDER_LEAD_OPTIONS.map((option) => {
            const available = futureOptions.some((candidate) => candidate.minutes === option.minutes)
            return (
              <TouchableOpacity
                key={option.minutes}
                accessibilityRole="button"
                accessibilityState={{ selected: leadMinutes === option.minutes, disabled: !available || busy }}
                disabled={!available || busy}
                onPress={() => void toggle(true, option.minutes)}
                style={{ paddingHorizontal: 11, paddingVertical: 8, borderRadius: 18, backgroundColor: leadMinutes === option.minutes ? colors.hero : colors.paper, opacity: available ? 1 : 0.45 }}
              >
                <Text style={{ color: leadMinutes === option.minutes ? colors.rust : colors.dim, fontFamily: fonts.body, fontSize: 12 }}>
                  {option.label}
                </Text>
              </TouchableOpacity>
            )
          })}
        </View>
      )}
    </View>
  )
}
