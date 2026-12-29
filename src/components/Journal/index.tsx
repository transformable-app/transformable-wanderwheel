'use client'
import { settingsFor } from '@/lib/wanderwheel/progressDefaults'
import { useCallback, useEffect, useLayoutEffect, useState, useRef } from 'react'
import Link from 'next/link'
import {
  ArrowUpRight,
  Server,
  Smartphone,
  Sun,
  CalendarDays,
  Compass,
  BookOpen,
  Bike,
  MapPin,
  Music2,
  ChevronRight,
  ChevronLeft,
  Plus,
  CheckCircle2,
  UserRound,
  Moon,
  Cloud,
  CloudFog,
  CloudDrizzle,
  CloudRain,
  Snowflake,
  CloudLightning,
  Tent,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogTitle, DialogDescription } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import {
  wanderwheel,
  MobileError,
  changeMembership,
  type PendingInvite,
  type InviteRole,
} from '@/lib/wanderwheel/client'
import { inviteEmail } from '@/lib/wanderwheel/inviteEmail'
import { MEDIA_UPGRADE_MESSAGE } from '@/lib/wanderwheel/mediaLimits'
import { canUploadJournalMedia } from '@/lib/wanderwheel/pricing'
import { Logo, Poster } from './Artwork'
import { headerScenery, landscape } from './scene'
import { createUseWeather } from '@/lib/wanderwheel/createUseWeather'
import { cities } from './cities'
import { PlanChat } from './PlanChat'
import { TripCalendar } from './TripCalendar'
import { JournalMap } from './Map'
import { PlaceLookup, type PlaceValue } from './PlaceLookup'
import { MediaUploadField } from './MediaUploadField'
import { JournalPhoto } from './JournalPhoto'
import demo from '../../../docs/wanderwheel-day.example.json'
import bundledDemo from '@/lib/wanderwheel/demoSnapshot.json'
import { instant } from '@/lib/wanderwheel/localTime'
import { rebaseDemoSnapshot, type DemoSnapshot } from '@/lib/wanderwheel/demoTrip'
const api = wanderwheel('')
// Upload one file at a time so several videos are not buffered by the server at once.
async function uploadJournalMedia(files: File[]) {
  const ids: string[] = []
  try {
    for (const file of files) ids.push((await api.uploadMedia(file, file.name)).id)
  } catch (e) {
    if (e instanceof MobileError && e.status === 402)
      throw new MobileError(402, 'MEDIA_SUBSCRIPTION_REQUIRED')
    throw e
  }
  return ids
}
function approxDistKm(a: number[], b: number[]) {
  const toRad = (deg: number) => (deg * Math.PI) / 180
  const dLat = toRad(b[1] - a[1])
  const dLon = toRad(b[0] - a[0])
  const lat1 = toRad(a[1])
  const lat2 = toRad(b[1])
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2
  return 2 * 6371 * Math.asin(Math.sqrt(h))
}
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
const manualProgressSettings = settingsFor('manual')

function ProgressFields({ initial }: { initial?: Trip['progressSettings'] }) {
  const [mode, setMode] = useState(initial?.mode ?? 'manual')
  const defaults = initial?.mode === mode ? initial : settingsFor(mode)
  const gps = mode === 'gps'
  const option = (name: Exclude<keyof typeof defaults, 'mode'>, label: string) => (
    <label className="progress-option">
      <input type="checkbox" name={name} defaultChecked={defaults[name]} /> {label}
    </label>
  )
  return <>
    <label>
      Progress mode
      <select name={initial ? 'mode' : 'progressMode'} value={mode}
        onChange={event => setMode(event.target.value as typeof mode)}>
        <option value="manual">Manual</option>
        <option value="schedule">Schedule</option>
        <option value="gps">GPS on mobile</option>
      </select>
    </label>
    {mode !== 'manual' && <fieldset key={mode} className="progress-options">
      <legend>Automatic progress</legend>
      {option('autoAdvanceDay', 'Advance the current day')}
      {option('autoUpdateDistance', gps ? 'Record driving distance' : 'Estimate mileage from completed days')}
      {option('autoUpdateStatus', 'Start the trip automatically')}
      {gps && option('autoDetectArrivals', 'Detect arrivals')}
      {option('autoCompleteTrip', gps ? 'Complete on final arrival' : 'Complete after the last day')}
      {gps && option('backgroundTracking', 'Allow background tracking on mobile')}
      {initial && option('paused', 'Pause automatic updates')}
      {gps && <p className="progress-note">Open the mobile app and allow location access. Live location sharing stays separate.</p>}
    </fieldset>}
  </>
}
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
  mediaIds?: string[]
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
const localToday = (() => {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
})()
const clock = (at: string, zone: string) =>
  new Date(at).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: zone })
const at = (p: Item) => p.startedAt || p.scheduledAt || p.visitedAt || p.startsAt || ''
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
const useWeather = createUseWeather({ useEffect, useLayoutEffect, useState })

export default function Journal({
  tripSlug,
  initialDemo,
}: {
  tripSlug?: string
  initialDemo?: DemoSnapshot | null
}) {
  const effectiveDemo = rebaseDemoSnapshot(initialDemo ?? (bundledDemo as unknown as DemoSnapshot))
  const baseTrip: Trip = effectiveDemo.trip ?? sample
  const baseEntries: Item[] = (effectiveDemo.timeline as Item[] | undefined) ?? initial
  const baseDiscoveries: Item[] | null = (effectiveDemo.discoveries as Item[] | undefined) ?? null
  const baseDays = baseTrip.planningDays ?? baseTrip.days
  const initialDayIdx = Math.max(
    0,
    baseDays.findIndex((d) => d.id === baseTrip.currentDayId),
  )
  const demoStorageKey = `wanderwheel-demo-v1:${baseTrip.id}`

  const [checkingTrip, setCheckingTrip] = useState(Boolean(tripSlug))
  const [trip, setTrip] = useState<Trip>(baseTrip),
    [index, select] = useState(initialDayIdx),
    [entries, save] = useState<Item[]>(baseEntries),
    [nearby, setNearby] = useState<Item[]>(baseDiscoveries ?? suggestions)
  const [panel, show] = useState(''),
    [item, pick] = useState<Item>(),
    [uploadFiles, setUploadFiles] = useState<File[]>([]),
    [detailFiles, setDetailFiles] = useState<File[]>([]),
    [filter, setFilter] = useState('All'),
    [error, report] = useState(''),
    [busy, setBusy] = useState(false),
    [signed, sign] = useState(false),
    [canUploadMedia, setCanUploadMedia] = useState(false)
  const [mediaUpgradeOpen, setMediaUpgradeOpen] = useState(false)
  const [followerId, setFollowerId] = useState<string>()
  const [inviteStatus, setInviteStatus] = useState('')
  const [trips, list] = useState<{ id: string; title: string; slug?: string | null }[]>([])
  const invite = useRef('')
  const pendingUpgrade = useRef<'monthly' | 'annual' | 'lifetime' | 'pro' | null>(null)
  const [appInvite, setAppInvite] = useState('')
  const redemption = useRef<{ token: string; request: Promise<unknown> } | null>(null)
  const creation = useRef<{ fingerprint: string; clientId: string } | null>(null)
  const [focused, setFocused] = useState<string>()
  const [totals, total] = useState(''),
    [route, path] = useState<number[][] | undefined>(effectiveDemo.trip?.route?.coordinates)
  const [timer, startTimer] = useState<number>()
  const [seconds, tick] = useState(0)
  const [review, reviewRide] = useState(false)
  const [galleryIndex, setGalleryIndex] = useState<number | null>(null)
  const [viewerPhotos, setViewerPhotos] = useState<{ entry: Item; mediaId: string }[]>([])
  useEffect(() => {
    if (!timer) return
    const interval = setInterval(() => tick(Math.floor((Date.now() - timer) / 1000)), 1000)
    return () => clearInterval(interval)
  }, [timer])
  useEffect(() => {
    const root = document.documentElement
    if (root.classList.contains('rad-bikes-active')) return
    let start: { x: number; y: number } | null = null
    const activate = () => {
      root.classList.add('rad-bikes-active')
      window.removeEventListener('scroll', activate)
      window.removeEventListener('mousemove', onMouseMove)
    }
    const onMouseMove = (e: MouseEvent) => {
      if (!start) {
        start = { x: e.clientX, y: e.clientY }
        return
      }
      if (Math.hypot(e.clientX - start.x, e.clientY - start.y) >= 24) {
        activate()
      }
    }
    window.addEventListener('scroll', activate, { passive: true })
    window.addEventListener('mousemove', onMouseMove, { passive: true })
    return () => {
      window.removeEventListener('scroll', activate)
      window.removeEventListener('mousemove', onMouseMove)
    }
  }, [])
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
  // The home demo can be a snapshot of the very same trip returned by the API.
  const [guest, setGuest] = useState(true)
  const planningDays = trip.planningDays ?? trip.days,
    day = planningDays[Math.min(index, planningDays.length - 1)],
    zone = day.timeZone
  const galleryPhotos = entries.flatMap((entry) =>
    (entry.mediaIds ?? []).map((mediaId) => ({ entry, mediaId })),
  )
  const selectedPhoto = galleryIndex === null ? null : viewerPhotos[galleryIndex] ?? null
  const privatePage = Boolean(tripSlug && guest)
  const [preview, setPreview] = useState<{
    origin: string | null
    destination: string | null
    scene: number
    variation: number
  } | null>()
  useEffect(() => {
    if (!privatePage || checkingTrip) return
    const controller = new AbortController()
    void fetch('/api/wanderwheel/preview/' + tripSlug, {
      signal: controller.signal,
      cache: 'no-store',
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!controller.signal.aborted) setPreview(data)
      })
      .catch(() => {
        if (!controller.signal.aborted) setPreview(null)
      })
    return () => controller.abort()
  }, [privatePage, checkingTrip, tripSlug])
  const canEdit = guest || trip.myRole === 'owner' || trip.myRole === 'editor'
  const canDelete = !guest && canEdit
  const progressSettings = { ...manualProgressSettings, ...trip.progressSettings }
  const [inviteRole, setInviteRole] = useState<InviteRole>('viewer')
  const [pending, setPending] = useState<PendingInvite[]>([])
  useEffect(() => {
    if (panel !== 'Trip access' || trip.myRole !== 'owner' || busy) return
    let active = true
    api
      .trip(trip.id)
      .invites()
      .then((items) => {
        if (active) setPending(items)
      })
      .catch(() => {
        if (active) report('Could not load pending invites.')
      })
    return () => {
      active = false
    }
  }, [panel, trip.id, trip.myRole, busy])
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
    setUploadFiles([])
    setDetailFiles([])
    pick(p)
    setInviteStatus('')
    setInviteRole('viewer')
    setPending([])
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
  const checkoutRedirectPath = useCallback(() => {
    const upgrade = pendingUpgrade.current
    if (upgrade === 'monthly' || upgrade === 'annual' || upgrade === 'lifetime') {
      return `/api/wanderwheel/checkout?plan=${upgrade}`
    }
    if (upgrade === 'pro') return '/api/wanderwheel/checkout'
    return null
  }, [])
  const maybeRedirectCheckout = useCallback(() => {
    const path = checkoutRedirectPath()
    if (!path) return false
    pendingUpgrade.current = null
    window.location.assign(path)
    return true
  }, [checkoutRedirectPath])
  const promptMediaUpgrade = useCallback(() => setMediaUpgradeOpen(true), [])
  const mediaUploadLocked = !guest && signed && !canUploadMedia
  const run = useCallback(async (fn: () => Promise<void>) => {
    setBusy(true)
    report('')
    try {
      await fn()
    } catch (e) {
      if (e instanceof MobileError && e.code === 'FREE_TRIP_LIMIT_REACHED') {
        report('You’ve used all five free trips. Upgrade on /pricing to plan unlimited trips.')
        return
      }
      if (e instanceof MobileError && e.code === 'MEDIA_SUBSCRIPTION_REQUIRED') {
        setCanUploadMedia(false)
        setUploadFiles([])
        setDetailFiles([])
        report(MEDIA_UPGRADE_MESSAGE + ' Your media was removed. Upgrade on /pricing.')
        setMediaUpgradeOpen(true)
        return
      }
      report(
        e instanceof MobileError
          ? e.status === 402 || e.code === 'SUBSCRIPTION_REQUIRED'
            ? 'Your free account includes one trip. Upgrade on /pricing to plan unlimited trips.'
            : e.status === 412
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
      const query = new URLSearchParams(window.location.search)
      const inviteToken = query.get('invite')
      const invitedTripId = query.get('trip')
      if (inviteToken && invitedTripId) {
        if (redemption.current?.token !== inviteToken) {
          redemption.current = {
            token: inviteToken,
            request: api.redeemInvite(invitedTripId, inviteToken),
          }
        }
        try {
          await redemption.current.request
        } catch (error) {
          redemption.current = null
          throw error
        }
        setAppInvite('')
        query.delete('invite')
        query.delete('trip')
        query.delete('email')
        const suffix = query.toString()
        window.history.replaceState(
          null,
          '',
          window.location.pathname + (suffix ? '?' + suffix : ''),
        )
      }
      const { docs, followerId } = await pages(api.trips)
      setFollowerId(followerId)
      list(docs)
      sign(true)
      try {
        const me = await api.me()
        setCanUploadMedia(canUploadJournalMedia(me))
      } catch {
        // The server still enforces access if the account status is unavailable.
        setCanUploadMedia(true)
      }
      if (maybeRedirectCheckout()) return
      let key =
        id || invitedTripId || (tripSlug ? docs.find((t) => t.slug === tripSlug)?.id : docs[0]?.id)
      // Older list responses may omit slugs even when the trip detail has one.
      if (tripSlug && !key) {
        for (const entry of docs) {
          if (!entry.slug && (await api.trip(entry.id).read()).slug === tripSlug) {
            key = entry.id
            break
          }
        }
      }
      if (!key && tripSlug) {
        open('')
        return
      }
      if (!key) {
        if (followerId) {
          setGuest(true)
          setTrip(baseTrip)
          select(initialDemo ? initialDayIdx : 1)
          save(baseEntries)
          path(initialDemo?.trip?.route?.coordinates)
          open('My trips')
        } else open('New trip')
        return
      }
      const t = await api.trip(key).read()
      if (t.slug && tripSlug && t.slug !== tripSlug) {
        window.location.assign('/trips/' + t.slug)
        return
      }
      setFocused(undefined)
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
      if (t.slug && !tripSlug) window.history.replaceState(null, '', '/trips/' + t.slug)
      setGuest(false)
      setTrip(t)
      open('')
    },
    [open, tripSlug, maybeRedirectCheckout],
  )
  const pricingLink =
    error.includes('/pricing') || error.includes('Upgrade') ? (
      <a href="/pricing">View pricing</a>
    ) : null
  useEffect(() => {
    if (guest || !signed || panel || trip.status === 'archived') return
    let cancelled = false
    const timer = window.setInterval(async () => {
      if (document.visibilityState !== 'visible') return
      try {
        const next = await api.trip(trip.id).read()
        if (cancelled || next.revision <= trip.revision) return
        if (next.currentDayId !== trip.currentDayId)
          select(Math.max(0, next.days.findIndex(day => day.id === next.currentDayId)))
        setTrip(next)
      } catch { /* Keep the last saved journal visible while offline. */ }
    }, 60_000)
    return () => { cancelled = true; window.clearInterval(timer) }
  }, [guest, signed, panel, trip.id, trip.revision, trip.currentDayId, trip.status])
  useEffect(() => {
    try {
      const stored = localStorage.getItem(demoStorageKey)
      if (stored) save(JSON.parse(stored))
    } catch {
      /* Storage may be disabled. */
    }
    const query = new URLSearchParams(location.search)
    let cleanedQuery = false
    const upgradeParam = query.get('upgrade')
    if (
      upgradeParam === 'monthly' ||
      upgradeParam === 'annual' ||
      upgradeParam === 'lifetime' ||
      upgradeParam === 'pro'
    ) {
      pendingUpgrade.current = upgradeParam
      query.delete('upgrade')
      cleanedQuery = true
    }
    const signupFree = query.get('signup') === 'free'
    if (signupFree) {
      query.delete('signup')
      cleanedQuery = true
    }
    if (cleanedQuery) {
      const suffix = query.toString()
      history.replaceState(
        null,
        '',
        location.pathname + (suffix ? '?' + suffix : '') + location.hash,
      )
    }
    const tripId = query.get('trip'),
      token = query.get('invite')
    if (tripId && token)
      setAppInvite(
        'wanderwheel://invite?' +
          new URLSearchParams({ trip: tripId, invite: token, server: location.origin }),
      )
    if (location.hash.startsWith('#setup=')) {
      invite.current = location.hash.slice(7)
      history.replaceState(null, '', location.pathname + location.search)
      open('Set up your account')
      return
    }
    if (invite.current) return
    void fetch('/api/users/me', { cache: 'no-store' })
      .then((r) => r.json())
      .then((d) => {
        if (d.user) return run(() => load())
        if (signupFree) open('Free account')
        else if (pendingUpgrade.current) open('Sign in')
      })
      .catch(() => {})
      .finally(() => setCheckingTrip(false))
  }, [load, run, open])
  useEffect(() => {
    const n = ++seq.current
    if (guest) {
      if (baseDiscoveries) {
        const nearDay = baseDiscoveries
          .filter((d) => Array.isArray(d.point) && d.point.length === 2)
          .map((d) => ({ item: d, dist: approxDistKm(day.center, d.point!) }))
          .filter((x) => x.dist <= 80)
          .sort((a, b) => a.dist - b.dist)
          .slice(0, 30)
          .map((x) => x.item)
        setNearby(nearDay.length ? nearDay : baseDiscoveries.slice(0, 20))
      } else {
        setNearby(index === 1 ? suggestions : [])
      }
      return
    }
    const client = api.trip(trip.id)
    void run(async () => {
      const [result, timelines, logs, items, map] = await Promise.all([
        client.day(day.id),
        Promise.all(planningDays.map((plannedDay) => client.day(plannedDay.id))),
        pages(client.logbook),
        pages((page) => api.nearby(...day.center, day.date, zone, 'all', page)).catch(() => null),
        client.route().catch(() => null),
      ])
      if (seq.current !== n) return
      const journalEntries = [
        ...timelines.flatMap((timeline) => timeline.timeline),
        ...logs.docs.filter((d) => d.kind === 'ride' || d.dayId !== day.id),
      ]
      save(Array.from(new Map(journalEntries.map((entry) => [entry.id, entry])).values()))
      setNearby(items?.docs ?? result.nearby)
      path(map?.route?.coordinates)
      total(logs.rideCount + ' rides · ' + miles(logs.totalRideDistanceM) + ' mi')
    })
  }, [trip.id, index, version, day, planningDays, guest, zone, run])
  const schedule = entries
    .filter((p) => p.dayId === day.id && p.kind !== 'ride')
    .sort((a, b) => at(a).localeCompare(at(b)))
  const firstVisit = schedule.find(
    (p) => p.kind === 'stop' && !/^(Gas · |Scenic break · |Explore )/.test(p.name),
  )
  const dayLabel =
    !guest && firstVisit
      ? `Day ${index + 1} via ${firstVisit.name}`
      : trip.planningDays?.[index]?.label
  const arrivedDayIds = trip.arrivedDayIds ?? []
  const isArrived = arrivedDayIds.includes(day.id)
  const currentProgressDay = Math.max(0, planningDays.findIndex((entry) => entry.id === trip.currentDayId))
  const nextDay = planningDays.slice(currentProgressDay).find(entry => !arrivedDayIds.includes(entry.id))
  const progressRatio =
    trip.plannedDistanceM > 0
      ? Math.max(0, Math.min(1, trip.traveledDistanceM / trip.plannedDistanceM))
      : Math.min(1, (currentProgressDay + (arrivedDayIds.includes(trip.currentDayId) ? 1 : 0)) / planningDays.length)
  const logged = entries
    .filter((p) => p.kind === 'ride' || (p.status === 'logged' && p.kind !== 'trail'))
    .sort((a, b) => at(a).localeCompare(at(b)))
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
  const focus = places.find((p) => p.id === focused) ?? schedule[0]
  const point =
    focus?.point?.length === 2 && focus.point.every(Number.isFinite) ? focus.point : day.center
  const { weather, sky } = useWeather(privatePage ? undefined : point)
  const WeatherIcon = weather
    ? {
        clear: weather.night ? Moon : Sun,
        cloudy: Cloud,
        fog: CloudFog,
        drizzle: CloudDrizzle,
        rain: CloudRain,
        snow: Snowflake,
        storm: CloudLightning,
      }[weather.kind]
    : MapPin
  function details(place: Item) {
    setFocused(place.id)
    open('Details', place)
  }
  const visit = (i: number) => {
    if (!guest && index !== i) {
      save([])
      setNearby([])
    }
    setFocused(undefined)
    select(i)
    if (panel !== 'Itinerary') show('')
  }
  function persist(next: Item[]) {
    localStorage.setItem(demoStorageKey, JSON.stringify(next))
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
      <button key={p.id} className="entry" onClick={() => details(p)}>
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
                      ? 'Overnight stay'
                      : p.name.startsWith('Gas · ')
                        ? 'Fuel'
                        : 'Stop'}
          </small>
        </span>
        {p.status === 'logged' ? <CheckCircle2 className="done" /> : <ChevronRight />}
      </button>
    )
  }
  const strip = (
    <div className="strip">
      {planningDays.map((d, i) => (
        <button
          className={d.date === localToday ? 'is-today' : undefined}
          aria-pressed={i === index}
          key={d.id}
          onClick={() => visit(i)}
        >
          <small>{date(d.date, { weekday: 'short' })}</small>
          {+d.date.slice(-2)}
          {d.date === localToday && <em>Today</em>}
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
        <h2>{dayLabel ?? [day.city, day.region].filter(Boolean).join(', ')}</h2>
        {canEdit && (
          <Button variant="ghost" onClick={() => open('Add stop')}>
            <Plus />
            Add stop
          </Button>
        )}
      </div>
      {canDelete && (
        <Button
          variant="ghost"
          disabled={busy || planningDays.length === 1}
          title={planningDays.length === 1 ? 'Delete the trip to remove its last day.' : undefined}
          onClick={() => open('Delete day')}
        >
          Delete day
        </Button>
      )}
      {schedule.map((p) => row(p, true))}
      {!schedule.length && <p>{busy ? 'Loading…' : 'No stops planned for this day.'}</p>}
      {actions}
    </section>
  )
  const form = ['Add stop', 'Log stop', 'Log ride', 'Reschedule'].includes(panel)
  const existing = item?.revision !== undefined
  const [checkoutURL, setCheckoutURL] = useState<string | null>()
  const [checkoutAttempt, retryCheckout] = useState(0)
  useEffect(() => {
    if (signed || privatePage) return
    const controller = new AbortController()
    void fetch('/api/wanderwheel/account', { cache: 'no-store', signal: controller.signal })
      .then(async (response) => (response.ok ? (await response.json()).url : null))
      .then((url) => {
        if (!controller.signal.aborted)
          setCheckoutURL(
            typeof url === 'string' && url.startsWith('https://buy.stripe.com/') ? url : null,
          )
      })
      .catch(() => {
        if (!controller.signal.aborted) setCheckoutURL(null)
      })
    return () => controller.abort()
  }, [signed, checkoutAttempt, privatePage])
  const freeSignup = (
    <Button type="button" onClick={() => open('Free account')}>
      Create a free account
    </Button>
  )
  const signup = checkoutURL ? (
    <Button type="button" onClick={() => window.location.assign(checkoutURL)}>
      Continue to Stripe Checkout <ArrowUpRight />
    </Button>
  ) : checkoutURL === null ? (
    <Button
      type="button"
      variant="outline"
      onClick={() => {
        setCheckoutURL(undefined)
        retryCheckout((value) => value + 1)
      }}
    >
      Check availability again
    </Button>
  ) : null
  const signupMessage =
    checkoutURL === undefined
      ? 'Checking account availability…'
      : checkoutURL === null
        ? 'Paid planning is currently unavailable. Your first trip is free.'
        : 'Save your trips, stops and rides across devices. After payment, check your email to set your password.'
  async function changeMember(user: string, role?: InviteRole) {
    await api.trip(trip.id).members(changeMembership(trip.members, user, role), trip.revision)
    await load(trip.id)
    open('Trip access')
  }
  async function submit(f: FormData) {
    const get = (k: string) => String(f.get(k) || '').trim()
    if (panel === 'Set up your account') {
      const result = await fetch('/api/wanderwheel/account', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ invite: invite.current, password: f.get('password') }),
      })
      if (result.status === 409)
        throw Error('This account already exists. Sign in with your email.')
      if (result.status === 403)
        throw Error('This setup link is invalid or expired. Contact support for a new link.')
      if (!result.ok) throw Error('Unable to set up your account. Please try again.')
      invite.current = ''
      open('Sign in')
      return
    }
    if (panel === 'Free account' || panel === 'Sign in') {
      if (panel === 'Free account') {
        const result = await fetch('/api/wanderwheel/account', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            plan: 'follower',
            email: get('email'),
            password: f.get('password'),
          }),
        })
        if (result.status === 409)
          throw Error('This email already has an account. Sign in instead.')
        if (result.status === 400)
          throw Error('Enter a valid email and a password of 12 to 128 characters.')
        if (!result.ok) throw Error('Free registration is unavailable. Please try again later.')
      }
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
      const patch: Parameters<ReturnType<typeof api.trip>['edit']>[0] = {}
      const dayId = get('dayId')
      const traveledDistanceM = Math.round(+get('distance') * 1609.344)
      const status = get('status') as Trip['status']
      if (dayId !== trip.currentDayId) patch.currentDayId = dayId
      if (get('distance') !== String(miles(trip.traveledDistanceM)) && traveledDistanceM !== trip.traveledDistanceM)
        patch.traveledDistanceM = traveledDistanceM
      if (status !== trip.status) patch.status = status
      if (trip.myRole === 'owner') {
        patch.progressSettings = {
          mode: get('mode') as 'manual' | 'schedule' | 'gps',
          autoAdvanceDay: f.get('autoAdvanceDay') === 'on',
          autoUpdateDistance: f.get('autoUpdateDistance') === 'on',
          autoUpdateStatus: f.get('autoUpdateStatus') === 'on',
          autoDetectArrivals: f.get('autoDetectArrivals') === 'on',
          autoCompleteTrip: f.get('autoCompleteTrip') === 'on',
          backgroundTracking: f.get('backgroundTracking') === 'on',
          paused: f.get('paused') === 'on',
        }
      }
      if (Object.keys(patch).length) {
        await api.trip(trip.id).edit(patch, trip.revision)
      }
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
      const tripInput: Omit<Parameters<typeof api.create>[0], 'clientId'> = {
        autoPlan: true,
        ...(get('routeDetails') ? { routeDetails: get('routeDetails') } : {}),
        origin,
        originPoint: [originPlace.longitude!, originPlace.latitude!],
        title,
        currentDayId: 'day-1',
        plannedDistanceM: Math.round(+get('distance') * 1609.344),
        traveledDistanceM: 0,
        status: 'planned',
        progressSettings: {
          ...manualProgressSettings,
          mode: (get('progressMode') || 'manual') as 'manual' | 'schedule' | 'gps',
          autoAdvanceDay: f.get('autoAdvanceDay') === 'on',
          autoUpdateDistance: f.get('autoUpdateDistance') === 'on',
          autoUpdateStatus: f.get('autoUpdateStatus') === 'on',
          autoDetectArrivals: f.get('autoDetectArrivals') === 'on',
          autoCompleteTrip: f.get('autoCompleteTrip') === 'on',
          backgroundTracking: f.get('backgroundTracking') === 'on',
        },
        ...(plannedRoute && get('distance') ? { route: plannedRoute } : {}),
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
      }
      const fingerprint = JSON.stringify(tripInput)
      if (creation.current?.fingerprint !== fingerprint)
        creation.current = { fingerprint, clientId: crypto.randomUUID() }
      const t = await api.create({ ...tripInput, clientId: creation.current.clientId })
      creation.current = null
      if (followerId) sessionStorage.setItem('wanderwheel-free-trip-saved', t.id)
      if (t.slug) window.location.assign('/trips/' + t.slug)
      else await load(t.id)
      return
    }
    const target = trip.days.find((d) => d.id === get('dayId')) ?? trip.days[index]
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
    const files = guest ? [] : uploadFiles.filter((file) => file.size > 0)
    if ((item?.mediaIds?.length ?? 0) + files.length > 20)
      throw Error('An entry can have up to 20 media files.')
    const mediaIds = guest
      ? []
      : [
          ...(item?.mediaIds ?? []),
          ...(await uploadJournalMedia(files)),
        ]
    if (panel === 'Log ride') {
      const body = {
        ...base,
        startedAt: when,
        distanceM: Math.round(+get('distance') * 1609.344),
        durationS: +get('duration') * 60,
        source: review ? ('timer' as const) : ('manual' as const),
        stopId: existing ? item?.id : undefined,
        discoveryId,
        ...(mediaIds.length ? { mediaIds } : {}),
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
          ? { visitedAt: when, note: base.note, ...(mediaIds.length ? { mediaIds } : {}) }
          : {
              scheduledAt: when,
              note: base.note,
              dayId: target.id,
              ...(mediaIds.length ? { mediaIds } : {}),
            }
      if (guest) {
        const entry = {
          ...base,
          ...item,
          ...patch,
          id: existing ? item!.id : base.clientId,
          dayId: target.id,
          kind: item?.kind || 'stop',
          point: stopPoint,
          mediaIds,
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
          mediaIds: mediaIds.length ? mediaIds : undefined,
        })
    }
    setFocused(undefined)
    select(trip.days.indexOf(target))
    refresh((v) => v + 1)
    open('')
  }
  return (
    <>
      {!guest && !privatePage && (
        <PlanChat
          key={trip.id}
          tripId={trip.id}
          routeDetails={trip.routeDetails}
          canEdit={canEdit && !guest}
          revision={trip.revision}
          onChanged={async () => {
            const updated = await api.trip(trip.id).read()
            setTrip(updated)
            select((index) => Math.min(index, updated.days.length - 1))
            refresh((v) => v + 1)
          }}
        />
      )}
      <header className="mast">
        <Link href="/" aria-label="Home">
          <Logo />
        </Link>
        {!privatePage && (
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
        )}
        <div className="journal-tools">
          <Button
            variant="ghost"
            size="icon"
            onClick={() => {
              const root = document.documentElement
              const theme = root.dataset.theme === 'dark' ? 'light' : 'dark'
              root.dataset.theme = theme
              try {
                localStorage.setItem('wanderwheel-theme', theme)
              } catch {
                // Keep the current page usable when storage is disabled.
              }
            }}
          >
            <span className="to-dark">
              <Moon />
              <span className="sr-only">Switch to dark mode</span>
            </span>
            <span className="to-light">
              <Sun />
              <span className="sr-only">Switch to light mode</span>
            </span>
          </Button>
          <Button onClick={() => open(signed ? 'My trips' : 'Sign in')}>
            <UserRound />
            {signed ? 'My trips' : 'Sign in'}
          </Button>
          {signed && !guest && trip.myRole === 'owner' && (
            <>
              <Button variant="outline" asChild>
                <a href="#trip-overview">Overview</a>
              </Button>
              <Button variant="outline" onClick={() => open('Trip access')}>
                Trip access
              </Button>
            </>
          )}
        </div>
      </header>
      <main className="journal">
        {error && !panel && (
          <p role="alert">
            {error} {pricingLink}{' '}
            {error.includes('Refresh before') && (
              <Button onClick={() => void run(() => load(trip.id))}>Refresh trip</Button>
            )}
          </p>
        )}
        {!signed && !checkingTrip && (
          <aside className="account-offer free-trip-offer" aria-labelledby="free-trip-heading">
            <div>
              <h2 id="free-trip-heading">Plan your first trip for free</h2>
              <p>
                Create a free account to save one route, even on a multi-day trip. No credit card
                required.
              </p>
            </div>
            {freeSignup}
          </aside>
        )}
        {privatePage ? (
          checkingTrip || preview === undefined ? (
            <p role="status">Opening trip…</p>
          ) : !preview ? (
            <section className="account-offer">
              <div>
                <h2>Trip unavailable</h2>
                <p>Check the link with the trip owner.</p>
              </div>
              {signed && <Button onClick={() => open('My trips')}>View my trips</Button>}
            </section>
          ) : (
            <>
              <section className="hero">
                <Poster scene={preview.scene} variation={preview.variation} />
                <div>
                  <b>Wanderwheel · Trip journal</b>
                  <h1>
                    {preview.origin && preview.destination ? (
                      <>
                        {preview.origin}
                        <br />
                        <em>to</em> {preview.destination}
                      </>
                    ) : preview.destination ? (
                      <>
                        Road trip <em>to</em> {preview.destination}
                      </>
                    ) : (
                      'Road trip'
                    )}
                  </h1>
                </div>
              </section>
              <section className="account-offer preview-offer">
                {signed ? (
                  <>
                    <div>
                      <h2>Follow this trip</h2>
                      {followerId ? (
                        <p>
                          Ask the trip owner for a personal invite link. Open it while signed in to
                          get access to the itinerary and logbook.
                        </p>
                      ) : (
                        <p>Ask the trip owner to add you as a viewer.</p>
                      )}
                    </div>
                    <Button disabled={busy} onClick={() => void run(() => load())}>
                      Refresh trip access
                    </Button>
                  </>
                ) : (
                  <>
                    <div>
                      <h2>Join this trip for free</h2>
                      <p>
                        Sign in or create a free account to accept your invitation. If you received
                        an email, use that address.
                      </p>
                    </div>
                    <div>
                      {freeSignup}
                      {appInvite && (
                        <Button variant="outline" asChild>
                          <a href={appInvite}>Open in Wanderwheel</a>
                        </Button>
                      )}
                      <Button variant="ghost" onClick={() => open('Sign in')}>
                        Sign in to view trip
                      </Button>
                    </div>
                  </>
                )}
              </section>
            </>
          )
        ) : (
          <>
            <aside className="trip-banner" aria-label="Trip start and updates">
              <CalendarDays aria-hidden="true" />
              <strong>
                {guest
                  ? 'Sample trip starts'
                  : trip.status === 'planned'
                    ? 'Trip starts'
                    : 'Trip started'}{' '}
                <time dateTime={trip.startDate}>
                  {date(trip.startDate, { month: 'long', day: 'numeric', year: 'numeric' })}
                </time>
              </strong>
              <p>
                Follow along in the <button onClick={() => open('Itinerary')}>Itinerary</button> for
                daily plans and the <button onClick={() => open('Logbook')}>Logbook</button> for
                stops and rides.
              </p>
            </aside>
            <section className="hero">
              <Poster
                {...landscape(day.city, point, focus?.name)}
                scenery={headerScenery(day.city, focus?.name, day.scenery)}
                kind={sky?.kind}
                night={sky?.night}
              />
              <div>
                <b>
                  {date(trip.startDate, { month: 'long', day: 'numeric' })} –{' '}
                  {date(trip.endDate, { month: 'short', day: 'numeric' })} / Day {index + 1} of{' '}
                  {trip.days.length}
                </b>
                <h1>
                  {dayLabel ?? (
                    <>
                      {trip.origin.split(',')[0]}
                      <br />
                      <em>to</em> {trip.days.at(-1)?.city}
                    </>
                  )}
                </h1>
                <p>
                  {Math.round(miles(trip.traveledDistanceM)).toLocaleString('en-US')} miles{' '}
                  {progressSettings.mode === 'schedule' && progressSettings.autoUpdateDistance
                    ? 'estimated'
                    : 'recorded'}
                  {' · '}
                  {Math.max(
                    0,
                    Math.round(miles(trip.plannedDistanceM - trip.traveledDistanceM)),
                  ).toLocaleString('en-US')}{' '}
                  to go ·{' '}
                  {isArrived ? 'Arrived' : nextDay ? `Next: ${nextDay.city}` : 'Final destination'}
                </p>
                <div
                  className="trip-progress-meter"
                  role="progressbar"
                  aria-label="Trip route progress"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={Math.round(progressRatio * 100)}
                >
                  <span style={{ width: `${Math.round(progressRatio * 100)}%` }} />
                </div>
                {!guest && trip.myRole === 'owner' && (
                  <Button size="sm" variant="outline" onClick={() => open('Trip progress')}>
                    {progressSettings.paused ? 'Resume progress' : 'Progress settings'}
                  </Button>
                )}
              </div>
              <span>
                <WeatherIcon />
                <strong>{focus?.name || day.city}</strong> ·{' '}
                {weather
                  ? weather.temp + '°F · ' + weather.kind
                  : guest
                    ? 'Sample trip'
                    : 'Day ' + (index + 1)}
              </span>
            </section>
            {strip}
            <div className="spread">
              {timeline}
              <section className="right">
                <JournalMap
                  key={trip.id + day.id}
                  demo={guest}
                  animateVan
                  stopVanAtCurrentDay={guest || progressSettings.mode === 'manual'}
                  progress={guest || progressSettings.mode === 'manual' ? undefined : progressRatio}
                  planned={trip.status === 'planned'}
                  days={planningDays}
                  destination={trip.planningDays ? trip.days.at(-1) : undefined}
                  origin={trip.originPoint}
                  index={index}
                  places={places}
                  visit={visit}
                  pick={(i) => details(places[i])}
                  route={route}
                />
                <div className="between">
                  <h2>
                    {day.city === trip.days[index].city ? 'Around ' + day.city : 'Along the route'}
                  </h2>
                  <Button variant="ghost" onClick={() => open('Explore')}>
                    Explore <ChevronRight />
                  </Button>
                </div>
                <div className="picks">{nearby.slice(0, 2).map((p) => row(p))}</div>
                {!nearby.length && <p>No listings nearby.</p>}
              </section>
            </div>
            <TripCalendar days={planningDays} index={index} items={entries} visit={visit} />
            {(trip.status === 'completed' || (!guest && trip.myRole === 'owner')) && (
              <section id="trip-overview" className="trip-recap" aria-labelledby="trip-recap-title">
                <div className="trip-recap-heading">
                  <div>
                    <p className="eyebrow">
                      {trip.status === 'completed'
                        ? 'The journey, remembered'
                        : 'Your journey at a glance'}
                    </p>
                    <h2 id="trip-recap-title">Trip overview</h2>
                    <p>
                      {trip.title} · {trip.days.length} days ·{' '}
                      {Math.round(miles(trip.plannedDistanceM)).toLocaleString('en-US')} miles
                      planned
                      {' · '}
                      {Math.round(miles(trip.traveledDistanceM)).toLocaleString('en-US')} miles
                      traveled
                    </p>
                  </div>
                  <Button variant="outline" onClick={() => open('Logbook')}>
                    View full logbook <ChevronRight />
                  </Button>
                </div>
                <div className="trip-recap-map">
                  <JournalMap
                    key={trip.id + '-recap'}
                    demo={false}
                    initialMode="route"
                    animateVan
                    progress={guest || progressSettings.mode === 'manual' ? undefined : progressRatio}
                    overview={{
                      originName: trip.origin,
                      showSpot: (marker) => {
                        const stop = planningDays[marker - 1] ?? trip.days.at(-1)!
                        const start = marker === 0
                        open('Route spot', {
                          id: start ? 'origin' : stop.id,
                          name: start ? trip.origin : stop.city,
                          kind: start
                            ? 'Starting point'
                            : marker > planningDays.length
                              ? 'Destination'
                              : 'Day ' + marker,
                          dayId: start ? planningDays[0].id : stop.id,
                          point: start ? trip.originPoint : stop.center,
                          note: start ? trip.startDate : stop.date,
                        })
                      },
                    }}
                    planned={trip.status === 'planned'}
                    days={planningDays}
                    destination={trip.planningDays ? trip.days.at(-1) : undefined}
                    origin={trip.originPoint}
                    index={Math.max(0, trip.days.length - 1)}
                    places={entries
                      .filter((entry) => entry.point)
                      .map((entry) => ({
                        name: entry.name,
                        point: entry.point,
                        kind: entry.kind,
                      }))}
                    visit={visit}
                    pick={(i) => {
                      const located = entries.filter((entry) => entry.point)[i]
                      if (located) details(located)
                    }}
                    route={route}
                  />
                </div>
                <div className="trip-recap-gallery">
                  {galleryPhotos.map(({ entry, mediaId }, photoIndex) => (
                    <figure key={entry.id + '-' + mediaId}>
                      <button
                        type="button"
                        className="trip-recap-photo"
                        aria-label={`View media ${photoIndex + 1} of ${galleryPhotos.length}: ${entry.name}`}
                        onClick={() => {
                          setViewerPhotos(galleryPhotos)
                          setGalleryIndex(photoIndex)
                        }}
                      >
                        <JournalPhoto mediaId={mediaId} alt={entry.name} />
                      </button>
                      <figcaption>
                        <strong>{entry.name}</strong>
                        <span>{entry.note || entry.kind}</span>
                      </figcaption>
                    </figure>
                  ))}
                  {!entries.some((entry) => entry.mediaIds?.length) && (
                    <p className="trip-recap-empty">
                      {trip.status === 'completed'
                        ? 'No photos or videos were added to this trip.'
                        : 'Photos and videos will appear here as you add them to your trip.'}
                    </p>
                  )}
                </div>
              </section>
            )}
          </>
        )}
      </main>
      {!privatePage && (
        <footer className="journal">
          {!signed && (
            <section className="account-offer">
              <div>
                <h2>Follow a trip for free</h2>
                <p>Create an account and ask the trip owner to send you a personal invite link.</p>
                {freeSignup}
              </div>
              <div className="paid-offer">
                <h3>Plan your own trips</h3>
                <p role="status">{signupMessage}</p>
                {signup}
              </div>
            </section>
          )}
          <a
            className="testflight-footer"
            href="https://testflight.apple.com/join/1jJWwuYW"
            target="_blank"
            rel="noopener noreferrer"
          >
            <span>
              <strong className="journal-footer-title">
                <Smartphone size={20} aria-hidden="true" />
                Try Wanderwheel for iPhone
              </strong>
              <span>Join the TestFlight beta and start planning your next trip.</span>
            </span>
            <span>Join TestFlight →</span>
          </a>
          <div className="hosting-footer">
            <div>
              <h2 className="journal-footer-title">
                <Server size={20} aria-hidden="true" />
                Host your own copy of Wanderwheel
              </h2>
              <p>Plan your route and keep a trip journal with your travel crew.</p>
            </div>
            <Button asChild>
              <a
                href="https://transformable.app/wanderwheel"
                target="_blank"
                rel="noopener noreferrer"
              >
                Host with transformable.app
                <ArrowUpRight size={18} aria-hidden="true" />
              </a>
            </Button>
          </div>
        </footer>
      )}
      <Dialog
        open={!!panel}
        onOpenChange={(v) => {
          if (!v) open('')
        }}
      >
        <DialogContent className="sheet">
          <DialogTitle>
            {panel === 'Details' || panel === 'Route spot' ? item?.name : panel}
          </DialogTitle>
          <DialogDescription>
            {panel === 'Route spot' ? (
              trip.title
            ) : privatePage ? (
              preview?.destination ? (
                'Follow the trip to ' + preview.destination
              ) : (
                'Wanderwheel · Private trip'
              )
            ) : (
              <>
                {guest ? 'Sample trip · Changes stay in this browser' : trip.title} ·{' '}
                {dayLabel ?? day.city}
              </>
            )}
          </DialogDescription>
          {error && (
            <p role="alert">
              {error} {pricingLink}{' '}
              {error.includes('Refresh before') && (
                <Button onClick={() => void run(() => load(trip.id))}>Refresh trip</Button>
              )}
            </p>
          )}
          {panel === 'Route spot' && item && (
            <>
              <p>
                {item.kind} ·{' '}
                {item.note &&
                  date(item.note, {
                    weekday: 'long',
                    month: 'long',
                    day: 'numeric',
                    year: 'numeric',
                  })}
              </p>
              {item.point && (
                <p>
                  {item.point[1].toFixed(4)}, {item.point[0].toFixed(4)}
                </p>
              )}
              <div>
                {entries.filter((entry) => entry.dayId === item.dayId).map((entry) => row(entry))}
              </div>
              <Button
                onClick={() =>
                  visit(
                    Math.max(
                      0,
                      trip.days.findIndex((d) => d.id === item.dayId),
                    ),
                  )
                }
              >
                View day
              </Button>
            </>
          )}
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
          {['Delete trip', 'Delete day', 'Delete entry'].includes(panel) &&
            canDelete &&
            (panel !== 'Delete trip' || trip.myRole === 'owner') && (
              <>
                <p>
                  {panel === 'Delete trip'
                    ? `Permanently delete “${trip.title}” and all its days, stops, rides, and location shares?`
                    : panel === 'Delete day'
                      ? `Permanently delete ${day.city} (${day.date}) and all stops and rides on this day?`
                      : `Permanently delete “${item?.name}”?${item?.kind === 'ride' ? '' : ' Any linked ride will stay in your logbook.'}`}
                </p>
                <p>
                  This cannot be undone.
                  {panel !== 'Delete trip' &&
                    ' Saved AI plan versions will be reset so deleted records cannot be restored.'}
                </p>
                <Button
                  variant="destructive"
                  disabled={busy}
                  onClick={() =>
                    void run(async () => {
                      const client = api.trip(trip.id)
                      if (panel === 'Delete trip') {
                        await client.delete(trip.revision)
                        window.location.assign('/')
                        return
                      }
                      if (panel === 'Delete day') await client.deleteDay(day.id, trip.revision)
                      else if (item?.revision !== undefined) {
                        if (item.kind === 'ride') await client.deleteRide(item.id, item.revision)
                        else await client.deleteStop(item.id, item.revision)
                      } else throw Error('Choose a saved entry to delete.')
                      seq.current++
                      await load(trip.id)
                      refresh((value) => value + 1)
                    })
                  }
                >
                  {busy ? 'Deleting…' : 'Delete permanently'}
                </Button>
                <Button variant="outline" disabled={busy} onClick={() => open('')}>
                  Cancel
                </Button>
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
              {item.mediaIds?.length ? (
                <section className="journal-item-gallery" aria-label={`${item.name} media`}>
                  {item.mediaIds.map((mediaId, itemPhotoIndex, ids) => {
                    return (
                      <button
                        key={mediaId}
                        type="button"
                        className="journal-item-photo"
                        aria-label={`View ${item.name} media ${itemPhotoIndex + 1} of ${ids.length}`}
                        onClick={() => {
                          setViewerPhotos(ids.map((id) => ({ entry: item, mediaId: id })))
                          setGalleryIndex(itemPhotoIndex)
                        }}
                      >
                        <JournalPhoto mediaId={mediaId} alt={item.name} />
                      </button>
                    )
                  })}
                </section>
              ) : null}
              {canEdit && !guest && item.revision !== undefined && (
                <>
                  <MediaUploadField
                    value={detailFiles}
                    onChange={setDetailFiles}
                    disabled={busy}
                    label="Add photos or videos"
                    onUpgrade={mediaUploadLocked ? promptMediaUpgrade : undefined}
                  />
                  {mediaUploadLocked && (
                    <p className="journal-upload-upgrade">
                      <strong>Bring your journey to life</strong> —{' '}
                      <Link href="/pricing">Upgrade to Pro</Link> to add photos and videos.
                    </p>
                  )}
                  {detailFiles.length > 0 && canUploadMedia && (
                    <Button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        void run(async () => {
                          if ((item.mediaIds?.length ?? 0) + detailFiles.length > 20)
                            throw Error('An entry can have up to 20 media files.')
                          const added = await uploadJournalMedia(detailFiles)
                          const mediaIds = [...new Set([...(item.mediaIds ?? []), ...added])]
                          const client = api.trip(trip.id)
                          if (item.kind === 'ride')
                            await client.editRide(item.id, { mediaIds }, item.revision!)
                          else await client.editStop(item.id, { mediaIds }, item.revision!)
                          pick({ ...item, mediaIds, revision: item.revision! + 1 })
                          setDetailFiles([])
                          refresh((value) => value + 1)
                        })
                      }
                    >
                      Upload media
                    </Button>
                  )}
                </>
              )}
              {canDelete && item.revision !== undefined && (
                <Button
                  variant="destructive"
                  disabled={busy}
                  onClick={() => open('Delete entry', item)}
                >
                  Delete {item.kind === 'ride' ? 'ride' : 'stop'}
                </Button>
              )}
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
              {followerId && (
                <>
                  <Button variant="outline" disabled={busy} onClick={() => void run(() => load())}>
                    Refresh shared trips
                  </Button>
                  <Button variant="outline" asChild>
                    <a href="/pricing">View Pro plans</a>
                  </Button>
                </>
              )}
              {trips.map((t) =>
                t.slug ? (
                  <Button key={t.id} variant="outline" asChild>
                    <a href={'/trips/' + t.slug}>{t.title}</a>
                  </Button>
                ) : (
                  <Button
                    key={t.id}
                    variant="outline"
                    onClick={() =>
                      run(async () => {
                        const detail = await api.trip(t.id).read()
                        if (!detail.slug)
                          throw Error('This trip has no URL yet. Refresh and try again.')
                        window.location.assign('/trips/' + detail.slug)
                      })
                    }
                  >
                    {t.title}
                  </Button>
                ),
              )}
              {canDelete && (
                <>
                  <Button variant="outline" onClick={() => open('Trip progress')}>
                    Update trip progress
                  </Button>
                  {trip.myRole === 'owner' && (
                    <Button
                      variant="destructive"
                      disabled={busy}
                      onClick={() => open('Delete trip')}
                    >
                      Delete trip
                    </Button>
                  )}
                </>
              )}
              <Button onClick={() => open('New trip')}>
                {followerId ? 'Plan my free trip' : 'New trip'}
              </Button>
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
          {panel === 'Trip access' && trip.myRole === 'owner' && (
            <>
              <label>
                Invite access
                <select
                  disabled={busy}
                  value={inviteRole}
                  onChange={(e) => setInviteRole(e.target.value as InviteRole)}
                >
                  <option value="viewer">View only</option>
                  <option value="editor">Can edit and manage trip</option>
                </select>
              </label>
              <p>
                Each link works once and expires in 14 days. Anyone with a copied link can accept
                it. Send by email to limit access to one address.
              </p>
              <form
                onSubmit={(event) => {
                  event.preventDefault()
                  const form = event.currentTarget
                  const email = String(new FormData(form).get('email')).trim()
                  setInviteStatus('')
                  void run(async () => {
                    try {
                      await api.trip(trip.id).sendInvite(email, inviteRole)
                    } catch (error) {
                      if (error instanceof MobileError) {
                        if (error.code === 'INVITE_EMAIL_UNAVAILABLE')
                          throw Error(
                            'Email delivery is unavailable. Copy the invite email instead.',
                          )
                        if (error.code === 'INVITE_EMAIL_FAILED')
                          throw Error('Could not send the invite. Try again or copy the email.')
                        if (error.status === 400) throw Error('Enter a valid email address.')
                      }
                      throw error
                    }
                    form.reset()
                    setInviteStatus('Invite sent to ' + email + '.')
                  })
                }}
              >
                <label>
                  Guest email
                  <Input
                    name="email"
                    type="email"
                    required
                    maxLength={254}
                    disabled={busy}
                    placeholder="guest@example.com"
                  />
                </label>
                <Button type="submit" disabled={busy}>
                  Send invite
                </Button>
              </form>
              <Button
                type="button"
                variant="outline"
                disabled={busy}
                onClick={() => {
                  setInviteStatus('')
                  void run(async () => {
                    const { slug, tripId, token } = await api.trip(trip.id).inviteLink(inviteRole)
                    if (!slug) throw Error('This trip does not have a share page yet.')
                    const draft = inviteEmail(
                      window.location.origin,
                      trip.title,
                      slug,
                      tripId,
                      token,
                      undefined,
                      inviteRole,
                    )
                    await navigator.clipboard.writeText(
                      'Subject: ' + draft.subject + '\n\n' + draft.text,
                    )
                    setInviteStatus('Invite email copied.')
                  })
                }}
              >
                Copy invite email
              </Button>
              {inviteStatus && <p role="status">{inviteStatus}</p>}
              <h3>People with access</h3>
              {trip.members.map((m) => (
                <div key={m.user}>
                  <strong>{m.name || m.email || m.user}</strong> · {m.role}
                  {m.role !== 'owner' && (
                    <>
                      <Button
                        variant="outline"
                        disabled={busy}
                        onClick={() =>
                          void run(() =>
                            changeMember(m.user, m.role === 'editor' ? 'viewer' : 'editor'),
                          )
                        }
                      >
                        {m.role === 'editor' ? 'Make viewer' : 'Make editor'}
                      </Button>
                      <Button
                        variant="outline"
                        disabled={busy}
                        onClick={() => void run(() => changeMember(m.user))}
                      >
                        Remove
                      </Button>
                    </>
                  )}
                </div>
              ))}
              {pending.length > 0 && <h3>Pending invites</h3>}
              {pending.map((i) => (
                <div key={i.id}>
                  {i.email || 'Link ' + i.id.slice(0, 6)} · {i.role} · expires{' '}
                  {new Date(i.expiresAt).toLocaleDateString()}
                  <Button
                    disabled={busy}
                    variant="outline"
                    onClick={() =>
                      void run(async () => {
                        await api.trip(trip.id).revokeInvite(i.id)
                      })
                    }
                  >
                    Revoke
                  </Button>
                </div>
              ))}
            </>
          )}
          {(form ||
            panel === 'Set up your account' ||
            panel === 'Free account' ||
            panel === 'Sign in' ||
            panel === 'New trip' ||
            panel === 'Trip progress') && (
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
                      {trip.days.map((d, i) => (
                        <option key={d.id} value={d.id}>
                          {d.date} · {trip.planningDays?.[i]?.label ?? d.city}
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
                  {trip.myRole === 'owner' && <ProgressFields initial={progressSettings} />}
                </>
              ) : panel === 'Set up your account' ? (
                <label>
                  Choose a password (at least 12 characters)
                  <Input
                    name="password"
                    type="password"
                    autoComplete="new-password"
                    minLength={12}
                    maxLength={128}
                    required
                  />
                </label>
              ) : panel === 'Free account' ? (
                <>
                  <p>Plan one trip for free and follow trips shared with you. No card required.</p>
                  <label>
                    Email
                    <Input
                      type="email"
                      name="email"
                      autoComplete="email"
                      defaultValue={
                        typeof window === 'undefined'
                          ? ''
                          : (new URLSearchParams(window.location.search).get('email') ?? '')
                      }
                      required
                    />
                  </label>
                  <label>
                    Password (at least 12 characters)
                    <Input
                      type="password"
                      name="password"
                      autoComplete="new-password"
                      minLength={12}
                      maxLength={128}
                      required
                    />
                  </label>
                  <Button
                    className="order-last"
                    type="button"
                    variant="link"
                    onClick={() => open('Sign in')}
                  >
                    Already have an account? Sign in
                  </Button>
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
                  <div className="signup-help">
                    {freeSignup}
                    {!privatePage && (
                      <>
                        <strong>Plan your own trips</strong>
                        <p role="status">{signupMessage}</p>
                        {signup}
                      </>
                    )}
                  </div>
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
                    ['distance', 'Road miles (optional)'],
                    ['start', 'Start date'],
                    ['end', 'End date'],
                  ].map(([k, label]) => (
                    <div key={k} className="grid gap-1">
                      <label>
                        {label}
                        <Input
                          aria-label={k === 'distance' ? 'Road miles' : label}
                          required={k !== 'distance'}
                          onClick={
                            k === 'distance'
                              ? undefined
                              : (event) => {
                                  try {
                                    event.currentTarget.showPicker?.()
                                  } catch {
                                    /* Native input remains usable. */
                                  }
                                }
                          }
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
                      {k === 'distance' && (
                        <small>
                          {routing
                            ? 'Calculating driving route…'
                            : plannedRoute && roadMiles && !milesManualRef.current
                              ? 'Estimated via Google Directions.'
                              : 'Leave blank to estimate distance using Google Directions.'}
                        </small>
                      )}
                    </div>
                  ))}
                  <ProgressFields />
                  <small>
                    Optional daily waypoints start on day one. Remaining days use the destination.
                  </small>
                  <label className="grid gap-1">
                    Route details (optional)
                    <textarea
                      name="routeDetails"
                      rows={4}
                      maxLength={4000}
                      className="rounded-md border border-input bg-background px-3 py-2 text-sm"
                      placeholder="For example: Stay overnight in Asheville on the first night, spend two nights near the Smokies, and avoid long driving days."
                    />
                    <small>
                      Describe overnight stops, must-see places, or travel preferences. Saved with
                      your trip and used for AI planning when available. Stays are suggestions; you
                      arrange bookings separately.
                    </small>
                  </label>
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
                        defaultValue={
                          item?.name ??
                          (panel === 'Log ride' && !guest
                            ? schedule.find(
                                (p) => p.kind === 'trail' && p.discoveryId && p.status !== 'logged',
                              )?.name
                            : undefined)
                        }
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
                      {trip.days.map((d, i) => (
                        <option key={d.id} value={d.id}>
                          {d.date} · {trip.planningDays?.[i]?.label ?? d.city}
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
                  {(panel === 'Log stop' || panel === 'Log ride') && !guest && (
                    <>
                      <MediaUploadField
                        value={uploadFiles}
                        onChange={setUploadFiles}
                        disabled={busy}
                        onUpgrade={mediaUploadLocked ? promptMediaUpgrade : undefined}
                      />
                      {mediaUploadLocked && (
                        <p className="journal-upload-upgrade">
                          <strong>Bring your journey to life</strong> —{' '}
                          <Link href="/pricing">Upgrade to Pro</Link> to add photos and videos.
                        </p>
                      )}
                    </>
                  )}
                </>
              )}
              {panel === 'New trip' && (
                <p>
                  Each day starts with a stop, a bike ride and a nearby event when available. You
                  can reschedule them later.
                </p>
              )}
              <Button disabled={busy || !!timer}>
                {form || panel === 'Trip progress'
                  ? 'Save'
                  : panel === 'Set up your account' || panel === 'Free account'
                    ? 'Create account'
                    : panel === 'Sign in'
                      ? 'Sign in'
                      : busy
                        ? 'Building itinerary…'
                        : 'Create trip'}
              </Button>
            </form>
          )}
        </DialogContent>
      </Dialog>
      <Dialog open={mediaUpgradeOpen} onOpenChange={setMediaUpgradeOpen}>
        <DialogContent className="sheet">
          <DialogTitle>Bring your journey to life</DialogTitle>
          <DialogDescription>
            Upgrade to Wanderwheel Pro to add photos and videos to stops and rides in your trip
            journal.
          </DialogDescription>
          <Button
            type="button"
            onClick={() => window.location.assign(new URL('/api/wanderwheel/checkout', location.origin))}
          >
            Upgrade to Pro
          </Button>
          <Button variant="outline" asChild>
            <Link href="/pricing">View pricing</Link>
          </Button>
        </DialogContent>
      </Dialog>
      <Dialog
        open={selectedPhoto !== null}
        onOpenChange={(open) => {
          if (!open) {
            setGalleryIndex(null)
            setViewerPhotos([])
          }
        }}
      >
        <DialogContent className="trip-photo-viewer" aria-describedby="trip-photo-description">
          {selectedPhoto && (
            <>
              <DialogTitle>{selectedPhoto.entry.name}</DialogTitle>
              <DialogDescription id="trip-photo-description">
                {selectedPhoto.entry.note || selectedPhoto.entry.kind} ·{' '}
                {(galleryIndex ?? 0) + 1} of {viewerPhotos.length}
              </DialogDescription>
              <JournalPhoto mediaId={selectedPhoto.mediaId} alt={selectedPhoto.entry.name} full />
              {viewerPhotos.length > 1 && (
                <nav className="trip-photo-viewer-nav" aria-label="Media navigation">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() =>
                      setGalleryIndex(
                        ((galleryIndex ?? 0) - 1 + viewerPhotos.length) % viewerPhotos.length,
                      )
                    }
                    aria-label="Previous media"
                  >
                    <ChevronLeft aria-hidden="true" /> Previous
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() =>
                      setGalleryIndex(((galleryIndex ?? 0) + 1) % viewerPhotos.length)
                    }
                    aria-label="Next media"
                  >
                    Next <ChevronRight aria-hidden="true" />
                  </Button>
                </nav>
              )}
            </>
          )}
        </DialogContent>
      </Dialog>
    </>
  )
}
