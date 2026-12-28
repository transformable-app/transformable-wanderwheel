import type { GPSFix, ProgressDay } from './progressTracking'

export type ProgressMutation = {
  clientId: string
  deviceId: string
  sequence: number
  distanceM: number
  observedAt: string
  arrivedDayId?: string
}
export type ProgressQueueState = {
  deviceId: string
  sequence: number
  previousFix: GPSFix | null
  arrivedDayIds: string[]
  items: ProgressMutation[]
}
export type ProgressTaskConfig = {
  tripId: string
  cacheScope: string
  days: ProgressDay[]
  currentDayId: string | null
  arrivedDayIds: string[]
  deviceId: string
  autoUpdateDistance: boolean
  autoDetectArrivals: boolean
}
export type ProgressStorage = {
  getItem(key: string): Promise<string | null>
  setItem(key: string, value: string): Promise<void>
  removeItem(key: string): Promise<void>
}

const key = (scope: string, tripId: string) =>
  `ww:progress:${encodeURIComponent(scope)}:${encodeURIComponent(tripId)}`
const taskKey = 'ww:progress:active-task'
let writes = Promise.resolve()

function serialize<T>(work: () => Promise<T>): Promise<T> {
  const next = writes.then(work, work)
  writes = next.then(
    () => undefined,
    () => undefined,
  )
  return next
}

export function createProgressQueue(storage: ProgressStorage, createId: () => string) {
  async function get(scope: string, tripId: string): Promise<ProgressQueueState> {
    const value = await storage.getItem(key(scope, tripId))
    if (value) {
      try {
        const parsed = JSON.parse(value) as ProgressQueueState
        if (parsed && typeof parsed.deviceId === 'string' && Array.isArray(parsed.items)) {
          return {
            deviceId: parsed.deviceId,
            sequence: Number.isInteger(parsed.sequence) ? parsed.sequence : 0,
            previousFix: parsed.previousFix ?? null,
            arrivedDayIds: Array.isArray(parsed.arrivedDayIds) ? parsed.arrivedDayIds : [],
            items: parsed.items,
          }
        }
      } catch {
        /* discard malformed local state */
      }
    }
    return { deviceId: createId(), sequence: 0, previousFix: null, arrivedDayIds: [], items: [] }
  }

  async function save(scope: string, tripId: string, state: ProgressQueueState) {
    await storage.setItem(key(scope, tripId), JSON.stringify(state))
  }

  async function append(
    scope: string,
    tripId: string,
    distanceM: number,
    observedAt: string,
    arrivedDayId?: string,
  ) {
    return serialize(async () => {
      const state = await get(scope, tripId)
      const item: ProgressMutation = {
        clientId: createId(),
        deviceId: state.deviceId,
        sequence: state.sequence + 1,
        distanceM: Math.max(0, Math.round(distanceM)),
        observedAt,
        ...(arrivedDayId ? { arrivedDayId } : {}),
      }
      state.sequence = item.sequence
      if (arrivedDayId && !state.arrivedDayIds.includes(arrivedDayId))
        state.arrivedDayIds.push(arrivedDayId)
      state.items.push(item)
      await save(scope, tripId, state)
      return item
    })
  }

  async function updateFix(scope: string, tripId: string, fix: GPSFix | null) {
    return serialize(async () => {
      const state = await get(scope, tripId)
      state.previousFix = fix
      await save(scope, tripId, state)
    })
  }

  async function acknowledge(scope: string, tripId: string, clientId: string) {
    return serialize(async () => {
      const state = await get(scope, tripId)
      await save(scope, tripId, {
        ...state,
        items: state.items.filter((item) => item.clientId !== clientId),
      })
    })
  }

  async function setTaskConfig(config: ProgressTaskConfig | null) {
    if (config) await storage.setItem(taskKey, JSON.stringify(config))
    else await storage.removeItem(taskKey)
  }

  async function getTaskConfig(): Promise<ProgressTaskConfig | null> {
    const value = await storage.getItem(taskKey)
    if (!value) return null
    try {
      return JSON.parse(value) as ProgressTaskConfig
    } catch {
      return null
    }
  }

  return { get, append, updateFix, acknowledge, setTaskConfig, getTaskConfig }
}
