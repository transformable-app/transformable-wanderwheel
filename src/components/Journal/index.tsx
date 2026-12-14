'use client'
import Link from 'next/link'
import { useCallback, useEffect, useState, useRef } from 'react'
import {
  Sun,
  CalendarDays,
  Compass,
  BookOpen,
  Bike,
  MapPin,
  Music2,
  ChevronRight,
  Plus,
  CheckCircle2,
  UserRound,
  CloudSun,
  Tent,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogTitle, DialogDescription } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { wanderwheel, MobileError } from '@/lib/wanderwheel/client'
import { Logo, Poster } from './Artwork'
import { cities } from './cities'
import { JournalMap } from './Map'
import { PlaceLookup, type PlaceValue } from './PlaceLookup'
import demo from '../../../docs/wanderwheel-day.example.json'
const api = wanderwheel('')
async function pages<T extends { docs: unknown[]; hasNextPage: boolean }>(
  read: (page: number) => Promise<T>,
) {
  const first = await read(1)
  let next = first
  for (let page = 2; next.hasNextPage; page++) {
    next = await read(page)
    first.docs.push(...next.docs)
  }
  return first
}
type Trip = Awaited<ReturnType<ReturnType<typeof api.trip>['read']>>
type Item = {
  id: string
  name: string
  kind: string
  dayId?: string
  point?: number[]
  scheduledAt?: string
  startsAt?: string | null
  visitedAt?: string | null
  startedAt?: string
  note?: string | null
  distanceM?: number | null
  durationS?: number
  status?: string
  revision?: number
  discoveryId?: string | null
}
const sampleDays = cities.map(([city, region, tz, lng, lat], i) => ({
  id: i === 1 ? demo.day.id : 'day-' + (i + 1),
  city,
  region,
  timeZone: 'America/' + tz,
  center: [lng, lat] as [number, number],
  date: '2026-06-' + (15 + i),
}))
const sample: Trip = {
  ...demo.trip,
  days: sampleDays,
  status: 'active',
  originPoint: [-75.17, 39.95],
  members: [],
  myRole: 'owner',
}
const initial: Item[] = [
  ...demo.timeline.map((t) => ({ ...t, dayId: demo.day.id })),
  {
    id: 'cleveland',
    dayId: 'day-1',
    name: 'Cleveland Lakefront',
    kind: 'ride',
    distanceM: 14806,
    durationS: 3180,
    startedAt: '2026-06-15T16:00:00Z',
    note: 'A windy ride beside Lake Erie.',
  },
  ...[
    'Edgewater Park',
    '',
    'Lake Mendota',
    'Falls Park',
    'Dinosaur Park',
    'Riverfront Park',
    'Bozeman Pond',
    'Clark Fork overlook',
    'Riverfront Park',
    'Point Defiance Park',
  ]
    .map((name, i) => ({
      name,
      id: 's' + i,
      kind: 'stop',
      dayId: sampleDays[i].id,
      scheduledAt: sampleDays[i].date + 'T20:00:00Z',
      status: i ? 'planned' : 'logged',
    }))
    .filter((x) => x.name),
]
const suggestions: Item[] = [
  ...demo.nearby,
  { id: 'market', kind: 'event', name: 'River North market', startsAt: '2026-06-16T17:00:00Z' },
  { id: 'north', kind: 'trail', name: 'Lakefront Trail North', distanceM: 9978 },
  { id: 'park', kind: 'stop', name: 'Millennium Park' },
]
const miles = (n: number) => +(n / 1609.344).toFixed(1)
const date = (s: string, opts: Intl.DateTimeFormatOptions) =>
  new Date(s + 'T12:00Z').toLocaleDateString('en-US', { ...opts, timeZone: 'UTC' })
const clock = (at: string, zone: string) =>
  new Date(at).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: zone })
const at = (p: Item) => p.startedAt || p.scheduledAt || p.visitedAt || p.startsAt || ''
function instant(date: string, time: string, zone: string) {
  const target = Date.parse(date + 'T' + time + ':00Z')
  let t = target
  for (let n = 0; n < 3; n++) {
    const local = new Date(t).toLocaleString('sv-SE', { timeZone: zone }).replace(' ', 'T')
    const diff = target - Date.parse(local + 'Z')
    if (!diff) return new Date(t).toISOString()
    t += diff
  }
  throw Error('Choose a valid local time.')
}
const tabs = ['Today', 'Itinerary', 'Explore', 'Logbook']
const icons = [Sun, CalendarDays, Compass, BookOpen]
const defaultZone = () => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
  } catch {
    return 'UTC'
  }
}
const emptyPlace = (): PlaceValue => ({
  name: '',
  region: '',
  longitude: null,
  latitude: null,
  timeZone: defaultZone(),
})
function validatePlace(p: PlaceValue, label: string, needsRegionAndZone: boolean) {
  if (
    !p.name.trim() ||
    p.longitude === null ||
    p.latitude === null ||
    !Number.isFinite(p.longitude) ||
    !Number.isFinite(p.latitude) ||
    p.longitude < -180 ||
    p.longitude > 180 ||
    p.latitude < -90 ||
    p.latitude > 90
  ) {
    throw Error(`Choose ${label} from search results or enter coordinates manually.`)
  }
  if (needsRegionAndZone) {
    if (!p.region.trim()) throw Error(`Enter a state or region for ${label}.`)
    try {
      new Intl.DateTimeFormat('en', { timeZone: p.timeZone.trim() })
    } catch {
      throw Error(`Enter a valid IANA time zone for ${label} (for example, America/Chicago).`)
    }
  }
}
export default function Journal() {
  const [trip, setTrip] = useState(sample),
    [index, select] = useState(1),
    [entries, save] = useState(initial),
    [nearby, setNearby] = useState(suggestions)
  const [panel, show] = useState(''),
    [item, pick] = useState<Item>(),
    [filter, setFilter] = useState('All'),
    [error, report] = useState(''),
    [busy, setBusy] = useState(false),
    [signed, sign] = useState(false)
  const [trips, list] = useState<{ id: string; title: string }[]>([])
  const [weather, forecast] = useState(''),
    [totals, total] = useState(''),
    [route, path] = useState<number[][]>()
  const [timer, startTimer] = useState<number>()
  const [seconds, tick] = useState(0)
  const [review, reviewRide] = useState(false)
  useEffect(() => {
    if (!timer) return
    const interval = setInterval(() => tick(Math.floor((Date.now() - timer) / 1000)), 1000)
    return () => clearInterval(interval)
  }, [timer])
  const [originPlace, setOriginPlace] = useState<PlaceValue>(emptyPlace)
  const [destPlace, setDestPlace] = useState<PlaceValue>(emptyPlace)
  const [stopPlace, setStopPlace] = useState<PlaceValue>(emptyPlace)
  const [waypoints, setWaypoints] = useState<PlaceValue[]>([])
  const [roadMiles, setRoadMiles] = useState('')
  const [plannedRoute, setPlannedRoute] =
    useState<Awaited<ReturnType<typeof api.directions>>['route']>()
  const [routing, setRouting] = useState(false)
  const milesManualRef = useRef(false)
  const [version, refresh] = useState(0),
    seq = useRef(0)
  const guest = trip.id === sample.id,
    day = trip.days[index],
    zone = day.timeZone
  const canEdit = trip.myRole !== 'viewer'
  const searchPlaces = useCallback(async (query: string, signal: AbortSignal) => {
    try {
      return (await api.geocode(query, signal)).results
    } catch (e) {
      if (e instanceof MobileError)
        throw new Error(
          e.status === 503
            ? 'Location search is temporarily unavailable.'
            : e.code.replaceAll('_', ' '),
        )
      throw e
    }
  }, [])
  const open = useCallback((name: string, p?: Item) => {
    report('')
    startTimer(undefined)
    tick(0)
    reviewRide(false)
    setOriginPlace(emptyPlace())
    setDestPlace(emptyPlace())
    setStopPlace(emptyPlace())
    setWaypoints([])
    setRoadMiles('')
    setPlannedRoute(undefined)
    setRouting(false)
    milesManualRef.current = false
    pick(p)
    show(name)
  }, [])
  useEffect(() => {
    if (panel !== 'New trip') {
      setRouting(false)
      return
    }
    const validCoord = (p: PlaceValue) =>
      p.longitude !== null &&
      p.latitude !== null &&
      Number.isFinite(p.longitude) &&
      Number.isFinite(p.latitude)
    if (
      !validCoord(originPlace) ||
      !validCoord(destPlace) ||
      waypoints.some((w) => !validCoord(w))
    ) {
      setPlannedRoute(undefined)
      setRouting(false)
      return
    }
    const points: [number, number][] = [
      [originPlace.longitude!, originPlace.latitude!],
      ...waypoints.map((w) => [w.longitude!, w.latitude!] as [number, number]),
      [destPlace.longitude!, destPlace.latitude!],
    ]
    const controller = new AbortController()
    setRouting(true)
    void api
      .directions(points, controller.signal)
      .then((res) => {
        if (controller.signal.aborted || !res?.route?.coordinates?.length) return
        setPlannedRoute(res.route)
        if (!milesManualRef.current && res.distanceM > 0) {
          setRoadMiles(String(miles(res.distanceM)))
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setPlannedRoute(undefined)
      })
      .finally(() => {
        if (!controller.signal.aborted) setRouting(false)
      })
    return () => controller.abort()
  }, [panel, originPlace, destPlace, waypoints])
  const run = useCallback(async (fn: () => Promise<void>) => {
    setBusy(true)
    report('')
    try {
      await fn()
    } catch (e) {
      report(
        e instanceof MobileError
          ? e.status === 412
            ? 'This entry changed. Refresh before trying again.'
            : e.code.replaceAll('_', ' ')
          : e instanceof Error
            ? e.message
            : 'Please retry.',
      )
    } finally {
      setBusy(false)
    }
  }, [])
  const load = useCallback(
    async (id?: string) => {
      const docs = (await pages(api.trips)).docs
      list(docs)
      sign(true)
      const key = id || docs[0]?.id
      if (!key) {
        open('New trip')
        return
      }
      const t = await api.trip(key).read()
      select(
        Math.max(
          0,
          t.days.findIndex((d) => d.id === t.currentDayId),
        ),
      )
      save([])
      setNearby([])
      path(undefined)
      total('')
      setTrip(t)
      open('')
    },
    [open],
  )
  useEffect(() => {
    try {
      const stored = localStorage.getItem('wanderwheel-demo-v1')
      if (stored) save(JSON.parse(stored))
    } catch {
      /* Storage may be disabled. */
    }
    void fetch('/api/users/me', { cache: 'no-store' })
      .then((r) => r.json())
      .then((d) => {
        if (d.user) void run(() => load())
      })
      .catch(() => {})
  }, [load, run])
  useEffect(() => {
    const n = ++seq.current
    if (guest) {
      setNearby(index === 1 ? suggestions : [])
      return
    }
    const client = api.trip(trip.id)
    void run(async () => {
      const [result, logs, items, map] = await Promise.all([
        client.day(day.id),
        pages(client.logbook),
        pages((page) => api.nearby(...day.center, day.date, zone, 'all', page)).catch(() => null),
        client.route().catch(() => null),
      ])
      if (seq.current !== n) return
      save([
        ...result.timeline,
        ...logs.docs.filter((d) => d.kind === 'ride' || d.dayId !== day.id),
      ])
      setNearby(items?.docs ?? result.nearby)
      path(map?.route?.coordinates)
      total(logs.rideCount + ' rides · ' + miles(logs.totalRideDistanceM) + ' mi')
    })
  }, [trip.id, index, version, day, guest, zone, run])
  useEffect(() => {
    forecast('')
    const c = new AbortController()
    if (guest) return
    const [x, y] = day.center
    void fetch(
      `https://api.open-meteo.com/v1/forecast?latitude=${y.toFixed(2)}&longitude=${x.toFixed(2)}&current=temperature_2m&temperature_unit=fahrenheit`,
      { signal: c.signal, referrerPolicy: 'no-referrer' },
    )
      .then((r) => r.json())
      .then((d) => forecast(Math.round(d.current.temperature_2m) + '°F'))
      .catch(() => {})
    return () => c.abort()
  }, [day, guest])
  const schedule = entries
    .filter((p) => p.dayId === day.id && p.kind !== 'ride')
    .sort((a, b) => at(a).localeCompare(at(b)))
  const logged = entries
    .filter((p) => p.kind === 'ride' || (p.status === 'logged' && p.kind !== 'trail'))
    .sort((a, b) => at(b).localeCompare(at(a)))
  const filtered = nearby.filter(
    (p) =>
      filter === 'All' ||
      filter.toLowerCase() === p.kind + 's' ||
      (filter === 'Stops' && p.kind === 'camp'),
  )
  const places = [
    ...schedule.map((p) => ({ ...p, step: true })),
    ...nearby
      .filter((p) => !schedule.some((s) => s.name === p.name))
      .map((p) => ({ ...p, step: false })),
  ]
  const visit = (i: number) => {
    if (!guest && index !== i) {
      save([])
      setNearby([])
    }
    select(i)
    if (panel !== 'Itinerary') show('')
  }
  function persist(next: Item[]) {
    localStorage.setItem('wanderwheel-demo-v1', JSON.stringify(next))
    save(next)
  }
  function row(p: Item, scheduled = false) {
    const Icon =
      p.kind === 'trail' || p.kind === 'ride'
        ? Bike
        : p.kind === 'event'
          ? Music2
          : p.kind === 'camp'
            ? Tent
            : MapPin
    const z = trip.days.find((d) => d.id === p.dayId)?.timeZone || zone
    return (
      <button key={p.id} className="entry" onClick={() => open('Details', p)}>
        {scheduled && <time>{clock(at(p), z)}</time>}
        <i className={p.kind}>
          <Icon />
        </i>
        <span>
          <strong>{p.name}</strong>
          <small>
            {p.kind === 'ride'
              ? miles(p.distanceM || 0) + ' mi · ' + Math.round((p.durationS || 0) / 60) + ' min'
              : p.status === 'logged'
                ? 'Logged'
                : p.kind === 'trail'
                  ? (p.distanceM ? miles(p.distanceM) + ' mi · ' : '') + 'Bike trail'
                  : p.kind === 'event'
                    ? 'Event' + (!scheduled && at(p) ? ' · ' + clock(at(p), z) : '')
                    : p.kind === 'camp'
                      ? 'Camp'
                      : 'Stop'}
          </small>
        </span>
        {p.status === 'logged' ? <CheckCircle2 className="done" /> : <ChevronRight />}
      </button>
    )
  }
  const strip = (
    <div className="strip">
      {trip.days.map((d, i) => (
        <button aria-pressed={i === index} key={d.id} onClick={() => visit(i)}>
          <small>{date(d.date, { weekday: 'short' })}</small>
          {+d.date.slice(-2)}
        </button>
      ))}
    </div>
  )
  const actions = canEdit && (
    <div className="actions">
      <Button onClick={() => open('Log stop')}>
        <MapPin />
        Log stop
      </Button>
      <Button variant="outline" onClick={() => open('Log ride')}>
        <Bike />
        Log ride
      </Button>
    </div>
  )
  const timeline = (
    <section>
      <div className="between">
        <h2>
          {day.city}, {day.region}
        </h2>
        {canEdit && (
          <Button variant="ghost" onClick={() => open('Add stop')}>
            <Plus />
            Add stop
          </Button>
        )}
      </div>
      {schedule.map((p) => row(p, true))}
      {!schedule.length && <p>{busy ? 'Loading…' : 'No stops planned for this day.'}</p>}
      {actions}
    </section>
  )
  const form = ['Add stop', 'Log stop', 'Log ride', 'Reschedule'].includes(panel)
  const existing = item?.revision !== undefined
  async function submit(f: FormData) {
    const get = (k: string) => String(f.get(k) || '').trim()
    if (panel === 'Sign in') {
      const r = await fetch('/api/users/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: get('email'), password: f.get('password') }),
      })
      if (!r.ok) throw Error('Check your email and password.')
      await load()
      return
    }
    if (panel === 'Trip progress') {
      await api
        .trip(trip.id)
        .edit(
          {
            currentDayId: get('dayId'),
            traveledDistanceM: Math.round(+get('distance') * 1609.344),
            status: get('status') as Trip['status'],
          },
          trip.revision,
        )
      await load(trip.id)
      return
    }
    if (panel === 'New trip') {
      const start = get('start'),
        end = get('end'),
        length = (Date.parse(end) - Date.parse(start)) / 86400000 + 1
      if (length < 1 || length > 365) throw Error('Choose 1–365 days.')
      validatePlace(originPlace, 'an origin', false)
      validatePlace(destPlace, 'a destination', true)
      if (waypoints.length >= length)
        throw Error('Allow at least one day per waypoint plus a destination day.')
      waypoints.forEach((wp, i) => validatePlace(wp, `Day ${i + 1}`, true))
      const origin = originPlace.name.trim(),
        city = destPlace.name.trim(),
        center: [number, number] = [destPlace.longitude!, destPlace.latitude!],
        title = `${origin.split(',')[0].trim()} to ${city}`.slice(0, 100)
      const t = await api.create({
        clientId: crypto.randomUUID(),
        origin,
        originPoint: [originPlace.longitude!, originPlace.latitude!],
        title,
        currentDayId: 'day-1',
        plannedDistanceM: Math.round(+get('distance') * 1609.344),
        traveledDistanceM: 0,
        status: 'planned',
        ...(plannedRoute ? { route: plannedRoute } : {}),
        days: Array.from({ length }, (_, i) => {
          const wp = waypoints[i]
          return {
            id: 'day-' + (i + 1),
            city: wp ? wp.name.trim() : city,
            region: wp ? wp.region.trim() : destPlace.region.trim(),
            date: new Date(Date.parse(start) + 86400000 * i).toISOString().slice(0, 10),
            timeZone: wp ? wp.timeZone.trim() : destPlace.timeZone.trim(),
            center: wp ? [wp.longitude!, wp.latitude!] : center,
          }
        }),
      })
      await load(t.id)
      return
    }
    const target = trip.days.find((d) => d.id === get('dayId')) ?? day
    const when = instant(target.date, get('time'), target.timeZone)
    const isStopPlaceLookup = !item && (panel === 'Add stop' || panel === 'Log stop')
    let stopPoint = item?.point as [number, number] | undefined
    let placeName = get('name')
    if (isStopPlaceLookup) {
      placeName = stopPlace.name.trim()
      if (!placeName) throw Error('Enter a place name.')
      const hasLng = stopPlace.longitude !== null
      const hasLat = stopPlace.latitude !== null
      if (hasLng !== hasLat) {
        throw Error('Enter both longitude and latitude, or clear coordinates.')
      }
      if (hasLng && hasLat) {
        if (
          !Number.isFinite(stopPlace.longitude) ||
          !Number.isFinite(stopPlace.latitude) ||
          stopPlace.longitude! < -180 ||
          stopPlace.longitude! > 180 ||
          stopPlace.latitude! < -90 ||
          stopPlace.latitude! > 90
        ) {
          throw Error('Enter valid longitude (-180 to 180) and latitude (-90 to 90).')
        }
        stopPoint = [stopPlace.longitude!, stopPlace.latitude!]
      }
    }
    const base = {
      name: placeName,
      dayId: target.id,
      note: get('note'),
      clientId: crypto.randomUUID(),
    }
    const client = api.trip(trip.id)
    const discoveryId = item?.discoveryId || (!existing ? item?.id : undefined)
    if (panel === 'Log ride') {
      const body = {
        ...base,
        startedAt: when,
        distanceM: Math.round(+get('distance') * 1609.344),
        durationS: +get('duration') * 60,
        source: review ? ('timer' as const) : ('manual' as const),
        stopId: existing ? item?.id : undefined,
        discoveryId,
      }
      if (guest)
        persist([
          ...entries.map((e) => (e.id === item?.id ? { ...e, status: 'logged' } : e)),
          { ...body, id: base.clientId, kind: 'ride' },
        ])
      else await client.ride(body)
    } else {
      const patch =
        panel === 'Log stop'
          ? { visitedAt: when, note: base.note }
          : { scheduledAt: when, note: base.note, dayId: target.id }
      if (guest) {
        const entry = {
          ...base,
          ...item,
          ...patch,
          id: existing ? item!.id : base.clientId,
          dayId: target.id,
          kind: item?.kind || 'stop',
          point: stopPoint,
          revision: 1,
          status: panel === 'Log stop' ? 'logged' : 'planned',
        }
        persist([...entries.filter((p) => p.id !== entry.id), entry])
      } else if (existing) await client.editStop(item!.id, patch, item!.revision!)
      else
        await client.stop({
          ...base,
          ...patch,
          kind: (item?.kind || 'stop') as 'event' | 'trail' | 'stop' | 'camp',
          discoveryId,
          point: stopPoint,
        })
    }
    select(trip.days.indexOf(target))
    refresh((v) => v + 1)
    open('')
  }
  return (
    <>
      <header className="mast">
        <Logo />
        <nav>
          {tabs.map((t, i) => {
            const Icon = icons[i]
            return (
              <Button
                variant="ghost"
                key={t}
                aria-current={(panel || 'Today') === t ? 'page' : undefined}
                onClick={() =>
                  i ? open(t) : visit(trip.days.findIndex((d) => d.id === trip.currentDayId))
                }
              >
                <Icon />
                {t}
              </Button>
            )
          })}
        </nav>
        <Button onClick={() => open(signed ? 'My trips' : 'Sign in')}>
          <UserRound />
          {signed ? 'My trips' : 'Sign in'}
        </Button>
      </header>
      <main className="journal">
        {error && !panel && <p role="alert">{error}</p>}
        <section className="hero">
          <Poster scene={guest ? index + 1 : 5} />
          <div>
            <b>
              {date(trip.startDate, { month: 'long', day: 'numeric' })} –{' '}
              {date(trip.endDate, { month: 'short', day: 'numeric' })} / Day {index + 1} of{' '}
              {trip.days.length}
            </b>
            <h1>
              {trip.origin.split(',')[0]}
              <br />
              <em>to</em> {trip.days.at(-1)?.city}
            </h1>
            <p>
              {Math.round(miles(trip.traveledDistanceM)).toLocaleString('en-US')} miles traveled ·{' '}
              {Math.max(
                0,
                Math.round(miles(trip.plannedDistanceM - trip.traveledDistanceM)),
              ).toLocaleString('en-US')}{' '}
              to go
            </p>
          </div>
          <span>
            <CloudSun />
            {day.city} · {guest ? 'Sample trip' : weather || 'Day ' + (index + 1)}
          </span>
        </section>
        {strip}
        <div className="spread">
          {timeline}
          <section className="right">
            <JournalMap
              key={trip.id + day.id}
              demo={guest}
              days={trip.days}
              origin={trip.originPoint}
              index={index}
              places={places}
              visit={visit}
              pick={(i) => open('Details', places[i])}
              route={route}
            />
            <div className="between">
              <h2>Around {day.city}</h2>
              <Button variant="ghost" onClick={() => open('Explore')}>
                Explore <ChevronRight />
              </Button>
            </div>
            <div className="picks">{nearby.slice(0, 2).map((p) => row(p))}</div>
            {!nearby.length && <p>No listings nearby.</p>}
          </section>
        </div>
      </main>
      <Dialog
        open={!!panel}
        onOpenChange={(v) => {
          if (!v) open('')
        }}
      >
        <DialogContent className="sheet">
          <DialogTitle>{panel === 'Details' ? item?.name : panel}</DialogTitle>
          <DialogDescription>
            {guest ? 'Sample trip · Changes stay in this browser' : trip.title} · {day.city}
          </DialogDescription>
          {error && <p role="alert">{error}</p>}
          {panel === 'Itinerary' && (
            <>
              {strip}
              {timeline}
            </>
          )}
          {panel === 'Logbook' && (
            <>
              <strong>
                {guest
                  ? logged.filter((x) => x.kind === 'ride').length +
                    ' rides · ' +
                    miles(
                      logged.reduce((a, p) => a + (p.kind === 'ride' ? p.distanceM || 0 : 0), 0),
                    ) +
                    ' mi'
                  : totals}
              </strong>
              {actions}
              <div>{logged.map((p) => row(p))}</div>
            </>
          )}
          {panel === 'Explore' && (
            <>
              <Tabs value={filter} onValueChange={setFilter}>
                <TabsList>
                  {['All', 'Trails', 'Events', 'Stops'].map((t) => (
                    <TabsTrigger key={t} value={t}>
                      {t}
                    </TabsTrigger>
                  ))}
                </TabsList>
              </Tabs>
              <div>
                {filtered.map((p) => row(p))}
                {!filtered.length && 'No matching listings nearby.'}
              </div>
            </>
          )}
          {panel === 'Details' && item && (
            <>
              <p>
                {item.kind.toUpperCase()}{' '}
                {at(item) &&
                  ' · ' +
                    clock(
                      at(item),
                      trip.days.find((d) => d.id === item.dayId)?.timeZone || zone,
                    )}{' '}
                {item.distanceM ? ' · ' + miles(item.distanceM) + ' mi' : ''}
              </p>
              {item.note && <p>{item.note}</p>}
              {canEdit && item.status !== 'logged' && item.kind !== 'ride' && (
                <>
                  <Button
                    onClick={() => open(item.kind === 'trail' ? 'Log ride' : 'Log stop', item)}
                  >
                    Log {item.kind === 'trail' ? 'ride' : 'stop'}
                  </Button>
                  <Button
                    variant="outline"
                    onClick={() => open(existing ? 'Reschedule' : 'Add stop', item)}
                  >
                    {existing ? 'Reschedule' : 'Add to itinerary'}
                  </Button>
                </>
              )}
            </>
          )}
          {panel === 'My trips' && (
            <>
              {trips.map((t) => (
                <Button key={t.id} variant="outline" onClick={() => run(() => load(t.id))}>
                  {t.title}
                </Button>
              ))}
              {!guest && trip.myRole === 'owner' && (
                <Button variant="outline" onClick={() => open('Trip progress')}>
                  Update trip progress
                </Button>
              )}
              <Button onClick={() => open('New trip')}>New trip</Button>
              <Button
                variant="ghost"
                onClick={() =>
                  run(async () => {
                    await fetch('/api/users/logout', { method: 'POST' })
                    location.reload()
                  })
                }
              >
                Sign out
              </Button>
            </>
          )}
          {(form || panel === 'Sign in' || panel === 'New trip' || panel === 'Trip progress') && (
            <form
              key={panel}
              onSubmit={(e) => {
                e.preventDefault()
                const f = new FormData(e.currentTarget)
                void run(() => submit(f))
              }}
            >
              {panel === 'Trip progress' ? (
                <>
                  <label>
                    Current day
                    <select name="dayId" defaultValue={trip.currentDayId}>
                      {trip.days.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.date} · {d.city}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Miles traveled
                    <Input
                      name="distance"
                      type="number"
                      min="0"
                      step="any"
                      defaultValue={miles(trip.traveledDistanceM)}
                      required
                    />
                  </label>
                  <label>
                    Status
                    <select name="status" defaultValue={trip.status}>
                      {['planned', 'active', 'completed', 'archived'].map((s) => (
                        <option key={s}>{s}</option>
                      ))}
                    </select>
                  </label>
                </>
              ) : panel === 'Sign in' ? (
                <>
                  <label>
                    Email
                    <Input type="email" name="email" required />
                  </label>
                  <label>
                    Password
                    <Input name="password" type="password" required />
                  </label>
                  <Link href="/create-account">Create a traveler account</Link>
                </>
              ) : panel === 'New trip' ? (
                <>
                  <PlaceLookup
                    label="From"
                    placeholder="Search starting city or ZIP code"
                    value={originPlace}
                    onChange={setOriginPlace}
                    search={searchPlaces}
                  />
                  <PlaceLookup
                    label="Destination"
                    placeholder="Search destination city or ZIP code"
                    value={destPlace}
                    onChange={setDestPlace}
                    search={searchPlaces}
                    includeRegion
                    includeTimeZone
                    defaultTimeZone={defaultZone()}
                  />
                  {[
                    ['distance', 'Road miles'],
                    ['start', 'Start date'],
                    ['end', 'End date'],
                  ].map(([k, label]) => (
                    <div key={k} className="grid gap-1">
                      <label>
                        {label}
                        <Input
                          required
                          name={k}
                          type={k === 'distance' ? 'number' : 'date'}
                          min={k === 'distance' ? '0' : undefined}
                          step="any"
                          value={k === 'distance' ? roadMiles : undefined}
                          onChange={
                            k === 'distance'
                              ? (e) => {
                                  milesManualRef.current = e.target.value !== ''
                                  setRoadMiles(e.target.value)
                                }
                              : undefined
                          }
                        />
                      </label>
                      {k === 'distance' && (routing || plannedRoute) && (
                        <small>
                          {routing
                            ? 'Calculating driving route…'
                            : 'Estimated via Google Directions.'}
                        </small>
                      )}
                    </div>
                  ))}
                  <small>
                    Optional daily waypoints start on day one. Remaining days use the destination.
                  </small>
                  {waypoints.map((wp, i) => (
                    <fieldset key={i}>
                      <legend>Day {i + 1}</legend>
                      <PlaceLookup
                        label="City"
                        placeholder="Search waypoint city or ZIP code"
                        value={wp}
                        onChange={(next) =>
                          setWaypoints((prev) => prev.map((item, idx) => (idx === i ? next : item)))
                        }
                        search={searchPlaces}
                        includeRegion
                        includeTimeZone
                        defaultTimeZone={defaultZone()}
                      />
                    </fieldset>
                  ))}
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setWaypoints((prev) => [...prev, emptyPlace()])}
                  >
                    Add waypoint
                  </Button>
                  {waypoints.length > 0 && (
                    <Button
                      type="button"
                      variant="ghost"
                      onClick={() => setWaypoints((prev) => prev.slice(0, -1))}
                    >
                      Remove last waypoint
                    </Button>
                  )}
                </>
              ) : (
                <>
                  {!item && (panel === 'Add stop' || panel === 'Log stop') ? (
                    <PlaceLookup
                      label="Place"
                      placeholder="Search place, city, or ZIP code"
                      value={stopPlace}
                      onChange={setStopPlace}
                      search={searchPlaces}
                      searchEnabled={!guest}
                      required
                    />
                  ) : (
                    <label>
                      {panel === 'Log ride' ? 'Ride name' : 'Place'}
                      <Input
                        name="name"
                        defaultValue={item?.name}
                        readOnly={!!item}
                        required
                        maxLength={100}
                      />
                    </label>
                  )}
                  <label>
                    Trip day
                    <select
                      name="dayId"
                      defaultValue={day.id}
                      disabled={existing && item?.kind === 'trail'}
                    >
                      {trip.days.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.date} · {d.city}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Local time
                    <Input
                      type="time"
                      name="time"
                      required
                      defaultValue={
                        item && at(item)
                          ? new Date(at(item)).toLocaleTimeString('en-GB', {
                              hour: '2-digit',
                              minute: '2-digit',
                              timeZone: zone,
                            })
                          : '12:00'
                      }
                    />
                  </label>
                  {panel === 'Log ride' && (
                    <>
                      <label>
                        Distance (mi)
                        <Input
                          type="number"
                          min=".01"
                          step=".01"
                          name="distance"
                          required
                          defaultValue={item?.distanceM ? miles(item.distanceM) : undefined}
                        />
                      </label>
                      <label>
                        Duration (min)
                        <Input
                          type="number"
                          min="1"
                          max="1440"
                          key={review ? seconds : -1}
                          defaultValue={review ? Math.max(1, Math.round(seconds / 60)) : undefined}
                          name="duration"
                          required
                        />
                      </label>
                      <Button
                        variant="outline"
                        type="button"
                        onClick={() => {
                          if (timer) {
                            startTimer(undefined)
                            reviewRide(true)
                          } else {
                            tick(0)
                            reviewRide(false)
                            startTimer(Date.now())
                          }
                        }}
                      >
                        {timer
                          ? 'Finish & review · ' +
                            new Date(seconds * 1000).toISOString().slice(11, 19)
                          : review
                            ? 'Restart timer'
                            : 'Start ride timer'}
                      </Button>
                      {timer && <small>Keep this form open. Closing it discards the timer.</small>}
                    </>
                  )}
                  <label>
                    Notes
                    <Input name="note" defaultValue={item?.note || ''} maxLength={4000} />
                  </label>
                </>
              )}
              <Button disabled={busy || !!timer}>
                {form || panel === 'Trip progress'
                  ? 'Save'
                  : panel === 'Sign in'
                    ? 'Sign in'
                    : 'Create trip'}
              </Button>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </>
  )
}
