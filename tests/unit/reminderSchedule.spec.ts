import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  getReminderAvailability,
  reminderItemKey,
  reminderScopeKey,
  reminderTime,
} from '../../apps/mobile/src/lib/reminderSchedule'

describe('device reminder scheduling', () => {
  afterEach(() => vi.useRealTimers())

  it('schedules from the event timestamp and selected lead time', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-01T10:00:00.000Z'))
    const result = reminderTime({ kind: 'event', scheduledAt: '2026-12-01T12:00:00.000Z' }, 60)
    expect(result?.toISOString()).toBe('2026-12-01T11:00:00.000Z')
  })

  it('uses ride start time and rejects reminders that would already have fired', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-01T10:00:00.000Z'))
    expect(reminderTime({ kind: 'ride', startedAt: '2026-12-01T10:30:00.000Z' }, 15)?.toISOString())
      .toBe('2026-12-01T10:15:00.000Z')
    expect(reminderTime({ kind: 'stop', scheduledAt: '2026-12-01T10:30:00.000Z' }, 60)).toBeNull()
  })

  it('scopes an item key to the trip and account server', () => {
    const item = { kind: 'stop', id: 'stop-1' }
    expect(reminderItemKey('trip-a', item)).not.toBe(reminderItemKey('trip-b', item))
    expect(reminderScopeKey('https://one.example', 'user-1'))
      .not.toBe(reminderScopeKey('https://two.example', 'user-1'))
    expect(reminderScopeKey('https://one.example', 'user-1'))
      .not.toBe(reminderScopeKey('https://one.example', 'user-2'))
  })

  it('explains unavailable reminder states and keeps expired enabled reminders removable', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-01T10:00:00.000Z'))
    const expired = { kind: 'stop', scheduledAt: '2026-12-01T09:00:00.000Z' }

    expect(getReminderAvailability(expired, { hasScope: false, hasTrip: true, enabled: false })).toMatchObject({
      canEnable: false,
      canDisable: false,
      reason: 'sign-in',
    })
    expect(getReminderAvailability(expired, { hasScope: true, hasTrip: false, enabled: false })).toMatchObject({
      canEnable: false,
      canDisable: false,
      reason: 'trip-unavailable',
    })
    expect(getReminderAvailability(expired, { hasScope: true, hasTrip: true, enabled: false })).toMatchObject({
      canEnable: false,
      canDisable: false,
      reason: 'too-soon',
    })
    expect(getReminderAvailability(expired, { hasScope: true, hasTrip: true, enabled: true })).toMatchObject({
      canEnable: false,
      canDisable: true,
      reason: null,
    })
    expect(getReminderAvailability({ kind: 'stop' }, { hasScope: true, hasTrip: true, enabled: false })).toMatchObject({
      canEnable: false,
      canDisable: false,
      reason: 'no-time',
    })
  })
})
