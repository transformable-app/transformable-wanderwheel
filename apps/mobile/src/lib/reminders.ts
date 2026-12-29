import AsyncStorage from '@react-native-async-storage/async-storage'
import * as Notifications from 'expo-notifications'
import { Alert, Linking, Platform } from 'react-native'
import type { TimelineItem } from '@/components/TimelineEntry'
import { reminderItemKey, reminderTime } from './reminderSchedule'

const STORAGE_PREFIX = 'ww_reminders:'
const ACTIVE_SCOPE_KEY = `${STORAGE_PREFIX}active-scope`
const REMINDER_OPERATION_TIMEOUT_MS = 15_000

export class ReminderOperationTimeoutError extends Error {
  constructor() {
    super('This is taking longer than expected. Try again, or check notification permissions in Settings.')
    this.name = 'ReminderOperationTimeoutError'
  }
}

function withReminderTimeout<T>(operation: Promise<T>) {
  let timeout: ReturnType<typeof setTimeout>
  const bounded = new Promise<T>((resolve, reject) => {
    timeout = setTimeout(() => reject(new ReminderOperationTimeoutError()), REMINDER_OPERATION_TIMEOUT_MS)
    operation.then(resolve, reject)
  })
  return bounded.finally(() => clearTimeout(timeout))
}

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: false,
    shouldSetBadge: false,
  }),
})

export type ItemReminder = {
  leadMinutes: number
  notificationId: string
  scheduledAt: string
}

type ReminderMap = Record<string, ItemReminder>

function storageKey(scope: string) {
  return `${STORAGE_PREFIX}${scope}`
}

async function readMap(scope: string): Promise<ReminderMap> {
  try {
    const raw = await AsyncStorage.getItem(storageKey(scope))
    if (!raw) return {}
    const value = JSON.parse(raw) as ReminderMap
    return value && typeof value === 'object' ? value : {}
  } catch {
    return {}
  }
}

async function writeMap(scope: string, map: ReminderMap) {
  if (Object.keys(map).length === 0) await AsyncStorage.removeItem(storageKey(scope))
  else await AsyncStorage.setItem(storageKey(scope), JSON.stringify(map))
}

async function cancelEntry(entry?: ItemReminder) {
  if (!entry?.notificationId) return
  await Notifications.cancelScheduledNotificationAsync(entry.notificationId).catch(() => {})
}

export async function getItemReminder(scope: string, tripId: string, item: TimelineItem) {
  return (await readMap(scope))[reminderItemKey(tripId, item)] ?? null
}

async function ensurePermission(): Promise<'granted' | 'denied' | 'blocked'> {
  let permission = await Notifications.getPermissionsAsync()
  if (permission.granted) return 'granted'
  if (!permission.canAskAgain) return 'blocked'
  permission = await Notifications.requestPermissionsAsync()
  return permission.granted ? 'granted' : permission.canAskAgain ? 'denied' : 'blocked'
}

export async function enableItemReminder(
  scope: string,
  tripId: string,
  item: TimelineItem,
  leadMinutes: number,
  isCurrent: () => boolean = () => true,
): Promise<'enabled' | 'denied' | 'blocked' | 'too-soon' | 'cancelled'> {
  const triggerDate = reminderTime(item, leadMinutes)
  if (!triggerDate) return 'too-soon'

  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('trip-reminders', {
      name: 'Trip reminders',
      importance: Notifications.AndroidImportance.DEFAULT,
      vibrationPattern: [0, 250, 200, 250],
      lightColor: '#a83f21',
    })
  }

  const permission = await withReminderTimeout(ensurePermission())
  if (!isCurrent()) return 'cancelled'
  if (permission !== 'granted') return permission

  const map = await readMap(scope)
  const key = reminderItemKey(tripId, item)
  const previous = map[key]
  const scheduleOperation = Notifications.scheduleNotificationAsync({
    content: {
      title: `Coming up: ${item.name}`,
      body: `${item.kind === 'ride' ? 'Ride' : item.kind === 'event' ? 'Event' : 'Trip stop'} in ${leadMinutes < 60 ? `${leadMinutes} minutes` : leadMinutes === 60 ? '1 hour' : `${leadMinutes / 1440} day${leadMinutes === 1440 ? '' : 's'}`}.`,
      data: { tripId, itemId: item.id, kind: item.kind, reminderScope: scope },
      ...(Platform.OS === 'android' ? { channelId: 'trip-reminders' } : {}),
    },
    trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: triggerDate, ...(Platform.OS === 'android' ? { channelId: 'trip-reminders' } : {}) },
  })
  let notificationId: string
  try {
    notificationId = await withReminderTimeout(scheduleOperation)
  } catch (error) {
    // If the native schedule call resolves after the UI timed out, cancel its result.
    void scheduleOperation.then((lateId) => Notifications.cancelScheduledNotificationAsync(lateId).catch(() => {}), () => {})
    throw error
  }
  if (!isCurrent()) {
    await Notifications.cancelScheduledNotificationAsync(notificationId).catch(() => {})
    return 'cancelled'
  }
  map[key] = { leadMinutes, notificationId, scheduledAt: item.scheduledAt ?? item.startedAt ?? '' }
  try {
    await writeMap(scope, map)
  } catch (error) {
    await Notifications.cancelScheduledNotificationAsync(notificationId).catch(() => {})
    throw error
  }
  await cancelEntry(previous)
  return 'enabled'
}

export async function disableItemReminder(scope: string, tripId: string, item: TimelineItem) {
  const map = await readMap(scope)
  const key = reminderItemKey(tripId, item)
  await cancelEntry(map[key])
  delete map[key]
  await writeMap(scope, map)
}

export async function refreshItemReminderTime(scope: string, tripId: string, item: TimelineItem) {
  const map = await readMap(scope)
  const key = reminderItemKey(tripId, item)
  const previous = map[key]
  if (!previous) return
  const triggerDate = reminderTime(item, previous.leadMinutes)
  if (!triggerDate) {
    await cancelEntry(previous)
    delete map[key]
    await writeMap(scope, map)
    return
  }
  const notificationId = await Notifications.scheduleNotificationAsync({
    content: {
      title: `Coming up: ${item.name}`,
      body: `${item.kind === 'ride' ? 'Ride' : item.kind === 'event' ? 'Event' : 'Trip stop'} in ${previous.leadMinutes < 60 ? `${previous.leadMinutes} minutes` : previous.leadMinutes === 60 ? '1 hour' : `${previous.leadMinutes / 1440} day${previous.leadMinutes === 1440 ? '' : 's'}`}.`,
      data: { tripId, itemId: item.id, kind: item.kind, reminderScope: scope },
      ...(Platform.OS === 'android' ? { channelId: 'trip-reminders' } : {}),
    },
    trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: triggerDate, ...(Platform.OS === 'android' ? { channelId: 'trip-reminders' } : {}) },
  })
  map[key] = { ...previous, notificationId, scheduledAt: item.scheduledAt ?? item.startedAt ?? '' }
  try {
    await writeMap(scope, map)
  } catch (error) {
    await Notifications.cancelScheduledNotificationAsync(notificationId).catch(() => {})
    throw error
  }
  await cancelEntry(previous)
}

export async function clearReminderScope(scope: string) {
  const map = await readMap(scope)
  await Promise.all(Object.values(map).map(cancelEntry))
  await AsyncStorage.removeItem(storageKey(scope)).catch(() => {})
  if ((await AsyncStorage.getItem(ACTIVE_SCOPE_KEY)) === scope) {
    await AsyncStorage.removeItem(ACTIVE_SCOPE_KEY).catch(() => {})
  }
}

export async function activateReminderScope(scope: string | null) {
  const previous = await AsyncStorage.getItem(ACTIVE_SCOPE_KEY)
  if (previous && previous !== scope) await clearReminderScope(previous)
  if (scope) await AsyncStorage.setItem(ACTIVE_SCOPE_KEY, scope)
  else await AsyncStorage.removeItem(ACTIVE_SCOPE_KEY)
}

export function explainReminderPermission(result: 'denied' | 'blocked') {
  if (result === 'denied') {
    Alert.alert('Notifications not enabled', 'Allow notifications to schedule this trip reminder.')
    return
  }
  Alert.alert(
    'Notifications are blocked',
    'Enable notifications for Wanderwheel in your device settings to use trip reminders.',
    [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Open Settings', onPress: () => void Linking.openSettings() },
    ],
  )
}
