import type { z } from 'zod'
import type { Discovery } from '@/payload-types'
import { haversineM } from './fuel'
import { instant } from './localTime'
import { type details, localDate, savedStop } from './schema'
import type { StopSuggestion } from './suggestStops'

type Day = z.infer<typeof details>['days'][number] & { viaName?: string }
type Listing = Pick<
  Discovery,
  'id' | 'title' | 'kind' | 'point' | 'startsAt' | 'distanceM' | 'surface' | 'trailTags'
>

// Riders want real paved or gravel trails before unknown-surface routes.
const SURFACE_RANK: Record<string, number> = { paved: 0, gravel: 1, mixed: 2, dirt: 3 }

export function planDay(
  day: Day,
  listings: Listing[],
  used: Set<string>,
  alternatives: StopSuggestion[] = [],
  existing: z.infer<typeof savedStop>[] = [],
  flexibleStay?: z.infer<typeof savedStop>,
) {
  const nearby = listings.filter((p) => haversineM(day.center, p.point) <= 25000)
  const pick = (items: Listing[]) => items.find((p) => !used.has(p.id)) ?? items.at(0)
  const isGas = (name: string) => name.startsWith('Gas · ')
  const savedVisit = existing.find((p) => p.kind === 'stop' && !isGas(p.name))
  const savedRide = existing.find((p) => p.kind === 'trail')
  const stop = pick(
    nearby
      .filter((p) => p.kind === 'stop' && !isGas(p.title))
      .sort(
        (a, b) =>
          Number(/national park|national monument/i.test(b.title)) -
          Number(/national park|national monument/i.test(a.title)),
      ),
  )
  const camp = pick(nearby.filter((p) => p.kind === 'camp'))
  const gas = pick(nearby.filter((p) => p.kind === 'stop' && isGas(p.title)))
  const ride = pick(
    listings
      .filter(
        (p) =>
          p.kind === 'trail' &&
          /[a-z]{3}/i.test(p.title) &&
          (!p.trailTags?.includes('hike') || p.trailTags.includes('bike')) &&
          haversineM(day.center, p.point) <= 50000,
      )
      .sort(
        (a, b) =>
          (SURFACE_RANK[a.surface ?? ''] ?? 4) - (SURFACE_RANK[b.surface ?? ''] ?? 4) ||
          haversineM(day.center, a.point) - haversineM(day.center, b.point),
      ),
  )
  const availablePlaces = alternatives.filter(
    (p) => !used.has(p.discoveryId ?? p.name) && haversineM(day.center, p.point) <= 25000,
  )
  const alternative = availablePlaces.find((p) => p.kind !== 'camp' && !isGas(p.name))
  const lodging = availablePlaces.find((p) => p.kind === 'camp')
  const fuel = availablePlaces.find((p) => isGas(p.name))
  const via = day.viaName && !used.has(day.viaName) ? day.viaName : undefined
  const center = via ? day.center : (stop?.point ?? alternative?.point ?? day.center)
  const anchors = existing.flatMap((p) => (p.point ? [p.point] : []))
  if (flexibleStay?.point) anchors.push(flexibleStay.point)
  if (!savedVisit) anchors.push(center)
  if (!savedRide && ride) anchors.push(ride.point)
  if (!anchors.length) anchors.push(day.center)
  const available = (time: string) =>
    existing.every((p) => {
      const at = p.scheduledAt ?? p.visitedAt
      return !at || Math.abs(Date.parse(at) - Date.parse(time)) >= 90 * 60000
    })
  const distance = (event: Listing) => Math.min(...anchors.map((p) => haversineM(p, event.point)))
  const event = listings
    .filter(
      (p) =>
        p.kind === 'event' &&
        p.startsAt &&
        available(p.startsAt) &&
        !used.has(p.id) &&
        localDate(p.startsAt, day.timeZone) === day.date &&
        distance(p) <= 15000,
    )
    .sort((a, b) => distance(a) - distance(b))[0]
  const entries: z.infer<typeof savedStop>[] = []
  function add(entry: Omit<z.infer<typeof savedStop>, 'dayId' | 'scheduledAt'>, times: string[]) {
    const scheduledAt = times
      .filter(available)
      .find((time) =>
        entries.every((e) => Math.abs(Date.parse(e.scheduledAt!) - Date.parse(time)) >= 90 * 60000),
      )
    if (!scheduledAt) return
    entries.push(
      savedStop.parse({ ...entry, name: entry.name.slice(0, 100), dayId: day.id, scheduledAt }),
    )
    used.add(entry.discoveryId ?? entry.name)
  }
  // Reserve the fixed event time before fitting flexible stops around it.
  if (event?.startsAt && !existing.some((p) => p.kind === 'event'))
    add({ kind: 'event', name: event.title, point: event.point, discoveryId: event.id }, [
      new Date(event.startsAt).toISOString(),
    ])
  const slots = (...times: string[]) => times.map((t) => instant(day.date, t, day.timeZone))
  if (!savedVisit)
    add(
      {
        kind: 'stop',
        name:
          via ??
          stop?.title ??
          alternative?.name ??
          (day.city.includes(' en route to ')
            ? 'Scenic break · ' + day.city
            : 'Explore ' + day.city),
        point: center,
        discoveryId: via ? undefined : (stop?.id ?? alternative?.discoveryId),
      },
      slots('09:00', '11:00', '15:00'),
    )
  if (!savedRide)
    add(
      {
        kind: 'trail',
        name:
          ride?.title ??
          (day.city.includes(' en route to ')
            ? 'Bike ride · ' + day.city
            : 'Bike ride in ' + day.city),
        point: ride?.point,
        discoveryId: ride?.id,
        distanceM: ride?.distanceM,
        note: ride ? undefined : 'Open ride time. Choose a local route before setting out.',
      },
      slots('13:00', '10:30', '15:30', '17:30'),
    )
  if (flexibleStay) {
    // Keep the selected lodging and move check-in earlier for evening events.
    add(flexibleStay, slots('18:00', '16:30', '20:00', '21:30', '15:00'))
  } else if ((camp || lodging) && !existing.some((p) => p.kind === 'camp')) {
    add(
      {
        kind: 'camp',
        name: camp?.title ?? lodging!.name,
        point: camp?.point ?? lodging?.point,
        discoveryId: camp?.id ?? lodging?.discoveryId,
      },
      slots('18:00', '20:00', '16:30', '21:30'),
    )
  }
  if ((gas || fuel) && !existing.some((p) => isGas(p.name))) {
    add(
      {
        kind: 'stop',
        name: gas?.title ?? fuel!.name,
        point: gas?.point ?? fuel?.point,
        discoveryId: gas?.id ?? fuel?.discoveryId,
      },
      slots('11:00', '15:00', '16:30', '07:30'),
    )
  }
  return entries.sort((a, b) => a.scheduledAt!.localeCompare(b.scheduledAt!))
}
