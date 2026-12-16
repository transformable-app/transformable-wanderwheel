import type { BasePayload } from 'payload'
import { routeDays } from './routeDays'
import * as s from './schema'

export type DemoDiscovery = {
  id: string
  name: string
  kind: 'event' | 'trail' | 'stop' | 'camp' | 'utility'
  point: [number, number]
  difficulty?: 'easy' | 'moderate' | 'hard' | null
  distanceM?: number | null
  gainM?: number | null
  startsAt?: string | null
  endsAt?: string | null
  timeZone?: string | null
  summary?: string | null
}

export type DemoTimelineEntry = {
  id: string
  dayId?: string
  name: string
  kind: string
  scheduledAt?: string
  visitedAt?: string | null
  startedAt?: string
  note?: string | null
  distanceM?: number | null
  durationS?: number | null
  status?: 'logged' | 'planned'
  revision?: number
  discoveryId?: string | null
  point?: [number, number]
  mediaIds?: string[]
  source?: string
}

export type DemoSnapshot = {
  trip: {
    id: string
    slug?: string | null
    title: string
    origin: string
    originPoint: [number, number]
    routeDetails?: string
    days: Array<{
      id: string
      date: string
      city: string
      region: string
      timeZone: string
      center: [number, number]
      sceneKey?: string
      label?: string
    }>
    planningDays: Array<{
      id: string
      date: string
      city: string
      region: string
      timeZone: string
      center: [number, number]
      sceneKey?: string
      label?: string
    }>
    currentDayId: string
    plannedDistanceM: number
    traveledDistanceM: number
    status: 'planned' | 'active' | 'completed' | 'archived'
    route?: {
      type: 'LineString'
      coordinates: [number, number][]
    }
    startDate: string
    endDate: string
    destination: string
    dayCount: number
    revision: number
    myRole: 'owner'
    members: { user: string; role: 'editor' | 'viewer' }[]
  }
  timeline: DemoTimelineEntry[]
  discoveries: DemoDiscovery[]
}

const localDateString = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`

/** Move demo dates into the current week and select today's itinerary day. */
export function rebaseDemoSnapshot(snapshot: DemoSnapshot, now = new Date()): DemoSnapshot {
  const days = snapshot.trip.days
  if (!days.length) return snapshot

  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const monday = new Date(today)
  monday.setDate(today.getDate() - ((today.getDay() + 6) % 7))
  const dateForOffset = (offset: number) => {
    const date = new Date(monday)
    date.setDate(monday.getDate() + offset)
    return localDateString(date)
  }
  const indicesByDayId = new Map(days.map((day, index) => [day.id, index]))
  const originalDates = new Map(days.map((day, index) => [day.date, dateForOffset(index)]))
  const updateTimestamp = (value?: string | null, dayId?: string) => {
    if (!value) return value
    const dayIndex = dayId ? indicesByDayId.get(dayId) : undefined
    let date = originalDates.get(value.slice(0, 10))
    if (dayIndex !== undefined) {
      const sourceDate = Date.parse(`${days[dayIndex].date}T00:00:00Z`)
      const eventDate = Date.parse(`${value.slice(0, 10)}T00:00:00Z`)
      const offset = Math.round((eventDate - sourceDate) / 86_400_000)
      if (Number.isFinite(offset)) date = dateForOffset(dayIndex + offset)
    }
    return date ? `${date}${value.slice(10)}` : value
  }
  const rebasedDays = days.map((day, index) => ({ ...day, date: dateForOffset(index) }))
  const todayIndex = Math.min((today.getDay() + 6) % 7, rebasedDays.length - 1)
  const planningDays = (snapshot.trip.planningDays ?? days).map((day, index) => ({
    ...day,
    date: dateForOffset(index),
  }))

  return {
    ...snapshot,
    trip: {
      ...snapshot.trip,
      days: rebasedDays,
      planningDays,
      currentDayId: rebasedDays[todayIndex].id,
      startDate: rebasedDays[0].date,
      endDate: rebasedDays.at(-1)!.date,
    },
    timeline: snapshot.timeline.map((item) => ({
      ...item,
      scheduledAt: updateTimestamp(item.scheduledAt, item.dayId) ?? undefined,
      visitedAt: updateTimestamp(item.visitedAt, item.dayId),
      startedAt: updateTimestamp(item.startedAt, item.dayId) ?? undefined,
    })),
    discoveries: snapshot.discoveries.map((item) => ({
      ...item,
      startsAt: updateTimestamp(item.startsAt),
      endsAt: updateTimestamp(item.endsAt),
    })),
  }
}

export async function buildDemoSnapshot(payload: BasePayload): Promise<DemoSnapshot | null> {
  const tripsRes = await payload.find({
    collection: 'trips',
    limit: 10,
    depth: 0,
    sort: '-updatedAt',
    overrideAccess: true,
  })

  const trips = tripsRes.docs as Array<{
    id: string
    slug?: string | null
    revision?: number
    body?: Record<string, unknown>
  }>
  if (!trips.length) return null

  const tripDoc =
    trips.find((t) => (t.body as { status?: string } | undefined)?.status === 'active') ??
    trips.find((t) => (t.body as { status?: string } | undefined)?.status === 'planned') ??
    trips[0]

  const parsed = s.details.safeParse(tripDoc.body)
  if (!parsed.success) return null
  const data = parsed.data

  const [stopsRes, ridesRes, discoveriesRes] = await Promise.all([
    payload.find({
      collection: 'stops',
      where: { trip: { equals: tripDoc.id } },
      limit: 500,
      depth: 0,
      pagination: false,
      overrideAccess: true,
    }),
    payload.find({
      collection: 'rides',
      where: { trip: { equals: tripDoc.id } },
      limit: 500,
      depth: 0,
      pagination: false,
      overrideAccess: true,
    }),
    payload.find({
      collection: 'discoveries',
      where: { _status: { equals: 'published' } },
      limit: 250,
      depth: 0,
      pagination: false,
      overrideAccess: true,
    }),
  ])

  const rides = ridesRes.docs as Array<{ id: string; revision?: number; body?: unknown }>
  const stops = stopsRes.docs as Array<{ id: string; revision?: number; body?: unknown }>
  const loggedStopIds = new Set(
    rides.map((r) => (r.body as { stopId?: string } | undefined)?.stopId).filter(Boolean),
  )

  const serializedStops: DemoTimelineEntry[] = []
  for (const stopDoc of stops) {
    const body = s.savedStop.safeParse(stopDoc.body)
    if (!body.success) continue
    const done = Boolean(body.data.visitedAt || loggedStopIds.has(stopDoc.id))
    serializedStops.push({
      ...body.data,
      id: stopDoc.id,
      revision: stopDoc.revision,
      status: done ? 'logged' : 'planned',
    })
  }

  const serializedRides: DemoTimelineEntry[] = []
  for (const rideDoc of rides) {
    const body = s.ride.safeParse(rideDoc.body)
    if (!body.success) continue
    serializedRides.push({
      ...body.data,
      id: rideDoc.id,
      revision: rideDoc.revision,
      kind: 'ride',
      status: 'logged',
    })
  }

  const discoveries: DemoDiscovery[] = []
  for (const d of discoveriesRes.docs as Array<{
    id: string
    title: string
    kind: DemoDiscovery['kind']
    point?: number[] | null
    difficulty?: DemoDiscovery['difficulty']
    distanceM?: number | null
    gainM?: number | null
    startsAt?: string | null
    endsAt?: string | null
    timeZone?: string | null
    summary?: string | null
  }>) {
    if (!Array.isArray(d.point) || d.point.length !== 2) continue
    discoveries.push({
      id: d.id,
      name: d.title,
      kind: d.kind,
      point: [d.point[0], d.point[1]],
      difficulty: d.difficulty,
      distanceM: d.distanceM,
      gainM: d.gainM,
      startsAt: d.startsAt,
      endsAt: d.endsAt,
      timeZone: d.timeZone,
      summary: (d as { summary?: string | null }).summary ?? null,
    })
  }

  const planningDays = routeDays(data).map((day, index) => {
    const label = data.days[index]?.sceneKey
    return label ? { ...day, label } : day
  })

  return rebaseDemoSnapshot({
    trip: {
      id: tripDoc.id,
      slug: tripDoc.slug ?? null,
      ...data,
      planningDays,
      startDate: data.days[0].date,
      endDate: data.days[data.days.length - 1].date,
      destination: `${data.days[data.days.length - 1].city}, ${data.days[data.days.length - 1].region}`,
      dayCount: data.days.length,
      revision: tripDoc.revision ?? 1,
      myRole: 'owner',
      members: [],
    },
    timeline: [...serializedStops, ...serializedRides],
    discoveries,
  })
}
