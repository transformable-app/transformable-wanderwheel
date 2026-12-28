import type { ProgressSettings } from './schema'
import { defaultProgressSettings, localDate } from './schema'

export type ProgressDay = { id: string; date: string; timeZone: string }
export type ProgressBody = {
  days: ProgressDay[]
  currentDayId: string
  plannedDistanceM: number
  traveledDistanceM: number
  status: 'planned' | 'active' | 'completed' | 'archived'
  progressSettings?: ProgressSettings
  arrivedDayIds?: string[]
  progressUpdatedAt?: string
}

export function applyScheduledProgress(
  body: ProgressBody,
  now = new Date(),
  previousEstimatedDistanceM = 0,
): { body: ProgressBody; estimatedDistanceM: number } | null {
  const settings = body.progressSettings ?? defaultProgressSettings
  if (
    settings.mode === 'manual' ||
    settings.paused ||
    body.status === 'completed' ||
    body.status === 'archived'
  )
    return null

  // GPS mileage and completion require observations. Only the calendar day can
  // advance without a fix, including while the phone is offline.
  const schedule = settings.mode === 'schedule'
  const arrived = new Set(body.arrivedDayIds ?? [])
  let lastElapsedIndex = -1
  let completedDays = 0
  for (let index = 0; index < body.days.length; index++) {
    const day = body.days[index]
    const localToday = localDate(now.toISOString(), day.timeZone)
    if (localToday >= day.date) lastElapsedIndex = index
    if (localToday > day.date) completedDays++
    if (schedule && settings.autoDetectArrivals && localToday > day.date) arrived.add(day.id)
  }

  const next: ProgressBody = { ...body }
  const estimatedDistanceM = Math.round((body.plannedDistanceM * completedDays) / body.days.length)
  if (
    settings.autoAdvanceDay &&
    lastElapsedIndex > body.days.findIndex((day) => day.id === body.currentDayId)
  )
    next.currentDayId = body.days[lastElapsedIndex].id
  if (schedule && settings.autoUpdateDistance && lastElapsedIndex >= 0) {
    // A manual reduction is preserved for this schedule interval; the estimate catches up
    // when another day completes and advances beyond the previous scheduled estimate.
    if (estimatedDistanceM > previousEstimatedDistanceM)
      next.traveledDistanceM = Math.max(body.traveledDistanceM, estimatedDistanceM)
  }
  if (schedule && settings.autoDetectArrivals)
    next.arrivedDayIds = body.days.filter((day) => arrived.has(day.id)).map((day) => day.id)
  if (schedule && settings.autoUpdateStatus && body.status === 'planned' && lastElapsedIndex >= 0)
    next.status = 'active'
  if (
    schedule &&
    settings.autoCompleteTrip &&
    body.days.length > 0 &&
    localDate(now.toISOString(), body.days.at(-1)!.timeZone) > body.days.at(-1)!.date
  )
    next.status = 'completed'

  const changed =
    next.currentDayId !== body.currentDayId ||
    next.traveledDistanceM !== body.traveledDistanceM ||
    next.status !== body.status ||
    JSON.stringify(next.arrivedDayIds ?? []) !== JSON.stringify(body.arrivedDayIds ?? [])
  if (
    !changed &&
    !(schedule && settings.autoUpdateDistance && estimatedDistanceM > previousEstimatedDistanceM)
  )
    return null
  next.progressSettings = settings
  if (schedule) next.progressUpdatedAt = now.toISOString()
  return { body: next, estimatedDistanceM }
}
