import { z } from 'zod'
import { scenerySchema } from './scenery'
export const point = z.tuple([z.number().min(-180).max(180), z.number().min(-90).max(90)])
const name = z.string().trim().min(1).max(100)
const id = z.string().regex(/^[a-f0-9]{24}$/)
export const zone = z
  .string()
  .max(80)
  .refine((v) => {
    try {
      new Intl.DateTimeFormat('en', { timeZone: v })
      return true
    } catch {
      return false
    }
  })
export const line = z.strictObject({
  type: z.literal('LineString'),
  coordinates: z.array(point).min(2).max(20000),
})
const day = z.strictObject({
  id: z.string().regex(/^[\w-]{1,64}$/),
  date: z.iso.date(),
  city: name,
  region: name,
  timeZone: zone,
  center: point,
  sceneKey: name.optional(),
  scenery: scenerySchema.strict().optional(),
})
const meters = z.int().min(0).max(100000000)
export const progressSettings = z.strictObject({
  mode: z.enum(['manual', 'schedule', 'gps']),
  autoAdvanceDay: z.boolean(),
  autoUpdateDistance: z.boolean(),
  autoUpdateStatus: z.boolean(),
  autoDetectArrivals: z.boolean(),
  autoCompleteTrip: z.boolean(),
  backgroundTracking: z.boolean(),
  paused: z.boolean(),
})
export type ProgressSettings = z.infer<typeof progressSettings>
export const defaultProgressSettings: ProgressSettings = {
  mode: 'manual',
  autoAdvanceDay: false,
  autoUpdateDistance: false,
  autoUpdateStatus: false,
  autoDetectArrivals: false,
  autoCompleteTrip: false,
  backgroundTracking: false,
  paused: false,
}
export const details = z
  .strictObject({
    title: name,
    origin: name,
    originPoint: point,
    routeDetails: z.string().trim().max(4000).optional(),
    days: z.array(day).min(1).max(365),
    currentDayId: name,
    plannedDistanceM: meters,
    traveledDistanceM: meters,
    status: z.enum(['planned', 'active', 'completed', 'archived']),
    progressSettings: progressSettings.optional(),
    arrivedDayIds: z
      .array(z.string().regex(/^[\w-]{1,64}$/))
      .max(365)
      .optional(),
    progressUpdatedAt: z.iso.datetime().optional(),
    route: line.optional(),
  })
  .refine(
    (t) =>
      t.days.some((d) => d.id === t.currentDayId) &&
      new Set(t.days.map((d) => d.id)).size === t.days.length &&
      t.days.every((d, i) => !i || d.date > t.days[i - 1].date),
  )
export const tripPatch = z
  .strictObject(details.shape)
  .omit({ days: true, arrivedDayIds: true, progressUpdatedAt: true })
  .partial()
const clientId = z.uuid()
const createDetailsShape = z.strictObject(details.shape).omit({
  arrivedDayIds: true, progressUpdatedAt: true,
}).shape
export const tripCreate = z
  .strictObject({
    clientId,
    autoPlan: z.boolean().optional(),
    ...createDetailsShape,
  })
  .refine((t) => t.days.every((d) => isCurrentOrFutureDate(d.date, d.timeZone)), {
    message: 'Trip days must be today or in the future',
  })
export const progressInput = z.strictObject({
  clientId: z.uuid(),
  deviceId: z.uuid(),
  sequence: z.int().positive().max(Number.MAX_SAFE_INTEGER),
  distanceM: z.int().min(0).max(100000000),
  observedAt: z.iso.datetime(),
  arrivedDayId: z
    .string()
    .regex(/^[\w-]{1,64}$/)
    .optional(),
})
const common = { name, dayId: name, note: z.string().max(4000).nullable().optional() }
const instant = z.iso.datetime()
const mediaIds = z
  .array(id)
  .max(20)
  .refine((ids) => new Set(ids).size === ids.length)
  .optional()
export const soundtrack = z.strictObject({
  title: z.string().trim().min(1).max(140),
  artist: z.string().trim().max(140).optional(),
  album: z.string().trim().max(140).optional(),
  source: z.enum(['apple_music', 'jellyfin', 'spotify']),
})
export type Soundtrack = z.infer<typeof soundtrack>
export const stop = z
  .strictObject({
    ...common,
    kind: z.enum(['stop', 'camp', 'trail', 'event']),
    scheduledAt: instant.optional(),
    visitedAt: instant.optional(),
    point: point.optional(),
    discoveryId: id.optional(),
    mediaIds,
    soundtrack: soundtrack.optional(),
  })
  .refine((s) => !!(s.scheduledAt || s.visitedAt) && !(s.kind === 'trail' && s.visitedAt))
export const stopCreate = z.strictObject({ clientId, ...stop.shape })
export const stopPatch = z.strictObject({
  dayId: name.optional(),
  note: common.note,
  scheduledAt: instant.optional(),
  visitedAt: instant.optional(),
  mediaIds,
  soundtrack: soundtrack.optional(),
})
export const ride = z.strictObject({
  ...common,
  clientId,
  startedAt: instant,
  distanceM: meters.min(1),
  durationS: z.int().min(1).max(86400),
  source: z.enum(['manual', 'timer']),
  stopId: id.optional(),
  discoveryId: id.optional(),
  mediaIds,
  soundtrack: soundtrack.optional(),
})
export const ridePatch = z.strictObject({ mediaIds })
export const members = z
  .array(z.strictObject({ user: id, role: z.enum(['editor', 'viewer']) }))
  .max(50)
export const share = z.strictObject({
  recipients: z.array(id).min(1).max(50),
  durationMinutes: z.union([z.literal(60), z.literal(240), z.literal(1440)]),
})
export const sample = z.strictObject({ point, observedAt: instant })
export function isCurrentOrFutureDate(date: string, timeZone: string, now = new Date()) {
  return date >= localDate(now.toISOString(), timeZone)
}
export function localDate(at: string, timeZone: string) {
  return new Intl.DateTimeFormat('sv-SE', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(at))
}

export const savedStop = stop.safeExtend({ distanceM: z.number().nullish() })

export const placeMatch = z.strictObject({
  id: z.number().int().positive(),
  name,
  region: name,
  admin2: z.string().trim().max(100).optional(),
  countryCode: z.string().trim().max(10).optional(),
  country: z.string().trim().max(100).optional(),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  timeZone: zone.optional(),
})

export type PlaceMatch = z.infer<typeof placeMatch>

export const fuelStopsInput = z.strictObject({
  tankRangeM: z.number().int().min(80_000).max(1_600_000).optional(),
  reserveFraction: z.number().min(0.1).max(0.5).optional(),
  startingFuelFraction: z.number().min(0.15).max(1.0).optional(),
  energyMode: z.enum(['gas', 'ev', 'hybrid']).default('gas'),
  connectorTypes: z
    .array(z.enum(['NACS', 'CCS', 'J1772']))
    .max(3)
    .optional(),
})

export type FuelStopsInput = z.infer<typeof fuelStopsInput>

export const routeSuggestInput = z.strictObject({
  originQuery: z.string().trim().min(2).max(100).optional(),
  originPoint: point.optional(),
  destinationQuery: z.string().trim().min(2).max(100).optional(),
  destinationPoint: point.optional(),
  startDate: z.iso.date(),
  dayCount: z.number().int().min(1).max(30),
  pace: z.enum(['relaxed', 'balanced', 'direct']).default('balanced'),
  interests: z.array(z.string().trim().max(50)).max(8).optional(),
  optimizeStopOrder: z.boolean().default(false),
})

export type RouteSuggestInput = z.infer<typeof routeSuggestInput>

export const trailRecommendInput = z.strictObject({
  dayId: z.string().optional(),
  difficulty: z.enum(['easy', 'moderate', 'hard', 'any']).default('any'),
  minDistanceM: z.number().int().min(1).optional(),
  maxDistanceM: z.number().int().min(1).optional(),
  maxGainM: z.number().int().min(0).optional(),
  surfaces: z.array(z.enum(['paved', 'gravel', 'dirt', 'mixed'])).optional(),
  vibe: z.string().trim().max(120).optional(),
  limit: z.number().int().min(1).max(10).default(5),
})

export type TrailRecommendInput = z.infer<typeof trailRecommendInput>

export const revenuecatWebhookInput = z.object({
  event: z.object({
    type: z.string().min(1),
    app_user_id: z.string().min(1),
    environment: z.string().optional(),
    product_id: z.string().optional(),
    new_product_id: z.string().optional(),
    entitlement_ids: z.array(z.string()).nullish(),
    expiration_at_ms: z.number().nullable().optional(),
  }),
})
