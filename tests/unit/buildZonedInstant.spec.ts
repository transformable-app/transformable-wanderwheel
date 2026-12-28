import { describe, expect, it } from 'vitest'
import { buildZonedInstant } from '../../apps/mobile/src/lib/buildZonedInstant'

describe('buildZonedInstant', () => {
  it('keeps the selected trip date when the device zone is ahead of the trip zone', () => {
    const instant = buildZonedInstant('2026-06-16', '00:15', 'America/Los_Angeles')

    expect(instant).toBe('2026-06-16T07:15:00.000Z')
    expect(new Date(instant).toLocaleDateString('en-CA', { timeZone: 'America/Los_Angeles' }))
      .toBe('2026-06-16')
    // A device in New York would interpret the same wall time as 04:15Z,
    // which is still June 15 in Los Angeles and is rejected by the API.
    expect(new Date('2026-06-16T00:15:00-04:00').toISOString())
      .toBe('2026-06-16T04:15:00.000Z')
  })

  it('preserves midnight as the beginning of the selected trip day', () => {
    const instant = buildZonedInstant('2026-06-16', '00:00', 'America/Chicago')

    expect(instant).toBe('2026-06-16T05:00:00.000Z')
    expect(new Date(instant).toLocaleDateString('en-CA', { timeZone: 'America/Chicago' }))
      .toBe('2026-06-16')
  })

  it('rejects invalid and nonexistent local times instead of substituting now', () => {
    expect(() => buildZonedInstant('2026-02-30', '12:00', 'America/New_York')).toThrow(
      'Invalid trip date.',
    )
    expect(() => buildZonedInstant('2026-06-16', '25:00', 'America/New_York')).toThrow(
      'Enter a valid time.',
    )
    expect(() => buildZonedInstant('2026-03-08', '02:30', 'America/New_York')).toThrow(
      'That local time does not exist in the trip time zone.',
    )
  })
})
