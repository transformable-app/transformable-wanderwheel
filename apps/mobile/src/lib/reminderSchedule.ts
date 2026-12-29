type ReminderDateItem = {
  id?: string
  kind: string
  scheduledAt?: string
  startedAt?: string
}

export const REMINDER_LEAD_OPTIONS = [
  { minutes: 15, label: '15 minutes before' },
  { minutes: 60, label: '1 hour before' },
  { minutes: 1440, label: '1 day before' },
] as const

export function getReminderAvailability(
  item: ReminderDateItem,
  { hasScope, hasTrip, enabled }: { hasScope: boolean; hasTrip: boolean; enabled: boolean },
) {
  const futureOptions = REMINDER_LEAD_OPTIONS.filter((option) => reminderTime(item, option.minutes))
  const canDisable = enabled && hasScope && hasTrip

  const hasTime = Boolean(item.scheduledAt || (item.kind === 'ride' && item.startedAt))
  let reason: 'sign-in' | 'trip-unavailable' | 'no-time' | 'too-soon' | null = null
  if (!hasScope) reason = 'sign-in'
  else if (!hasTrip) reason = 'trip-unavailable'
  else if (!hasTime) reason = 'no-time'
  else if (!enabled && futureOptions.length === 0) reason = 'too-soon'

  return {
    canDisable,
    canEnable: hasScope && hasTrip && futureOptions.length > 0,
    futureOptions,
    reason,
  }
}

export function reminderTime(item: ReminderDateItem, leadMinutes: number) {
  if (!['stop', 'event', 'camp', 'trail', 'ride'].includes(item.kind)) return null
  const at = item.scheduledAt ?? (item.kind === 'ride' ? item.startedAt : undefined)
  if (!at) return null
  const timestamp = new Date(at).getTime() - leadMinutes * 60_000
  return Number.isFinite(timestamp) && timestamp > Date.now() ? new Date(timestamp) : null
}

export function reminderItemKey(tripId: string, item: Pick<ReminderDateItem, 'kind' | 'id'>) {
  return `${tripId}:${item.kind}:${item.id}`
}

export function reminderScopeKey(origin: string, userId: string) {
  return `${encodeURIComponent(origin)}:${encodeURIComponent(userId)}`
}
