import type { ProgressSettings } from './schema'

export function settingsFor(mode: ProgressSettings['mode']): ProgressSettings {
  return {
    mode,
    autoAdvanceDay: mode !== 'manual',
    autoUpdateDistance: mode !== 'manual',
    autoUpdateStatus: mode !== 'manual',
    autoDetectArrivals: mode === 'gps',
    autoCompleteTrip: false,
    backgroundTracking: false,
    paused: false,
  }
}
