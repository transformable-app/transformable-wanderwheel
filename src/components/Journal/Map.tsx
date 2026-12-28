import { useState, useRef, useEffect } from 'react'
import {
  Compass,
  Radar,
  Route,
  Minus,
  Plus,
  LocateFixed,
  Pause,
  Play,
  Bus,
  Music2,
  Bike,
  MapPin,
} from 'lucide-react'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { RadarLayer } from './RadarLayer'
import road from './route.json'

type Place = { name: string; point?: number[]; kind: string; step?: boolean }
type Props = {
  demo: boolean
  initialMode?: 'route' | 'nearby'
  overview?: { originName: string; showSpot: (marker: number) => void }
  animateVan?: boolean
  stopVanAtCurrentDay?: boolean
  planned?: boolean
  destination?: {city:string;center:number[]}
  days: { city: string; center: number[] }[]
  index: number
  places: Place[]
  visit: (i: number) => void
  pick: (i: number) => void
  origin: number[]
  route?: number[][]
  progress?: number
}
const project = ([x, y]: number[], size: number) => [
  ((x + 180) / 360) * size,
  ((1 - Math.asinh(Math.tan((y * Math.PI) / 180)) / Math.PI) / 2) * size,
]
export function JournalMap({
  demo,
  initialMode,
  overview,
  animateVan = false,
  stopVanAtCurrentDay = false,
  planned,
  days,
  destination,
  index,
  places,
  visit,
  pick,
  origin,
  route,
  progress,
}: Props) {
  const startOnRoute = demo ? index !== 1 : planned && index === 0
  const [mode, setMode] = useState<string>(initialMode ?? (startOnRoute ? 'route' : 'nearby'))
  const local = mode === 'nearby'
  const containerRef = useRef<HTMLDivElement>(null)
  const svgRef = useRef<SVGSVGElement>(null)
  const [viewport, setViewport] = useState({ width: 540, height: 306 })
  const { width, height } = viewport
  const [vanPaused, setVanPaused] = useState(false)
  useEffect(() => {
    if (!containerRef.current || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(([entry]) => {
      if (entry.contentRect.width > 0 && entry.contentRect.height > 0) {
        setViewport({ width: entry.contentRect.width, height: entry.contentRect.height })
      }
    })
    observer.observe(containerRef.current)
    return () => observer.disconnect()
  }, [])
  useEffect(() => {
    if (vanPaused) svgRef.current?.pauseAnimations?.()
    else svgRef.current?.unpauseAnimations?.()
  }, [vanPaused])
  const [zoom, setZoom] = useState(0)
  const [offset, move] = useState([0, 0])
  const drag = useRef<number[]>([])
  const reset = () => {
    setZoom(0)
    move([0, 0])
  }
  const [radar, setRadar] = useState(false)
  const [refresh, setRefresh] = useState(0)
  useEffect(() => {
    if (!radar) return
    const timer = setInterval(() => setRefresh((n) => n + 1), 300000)
    return () => clearInterval(timer)
  }, [radar])
  const mock = !radar && demo && (!local || index === 1)

  const hasStepFlags = places.some((p) => typeof p.step === 'boolean')
  const validPoint = (p: Place) =>
    Array.isArray(p.point) &&
    p.point.length === 2 &&
    Number.isFinite(p.point[0]) &&
    Number.isFinite(p.point[1])

  const scheduledSteps = places.filter((p) => (hasStepFlags ? p.step : true) && validPoint(p))
  const stepPoints =
    scheduledSteps.length > 0
      ? scheduledSteps.map((p) => p.point as [number, number])
      : places.filter(validPoint).map((p) => p.point as [number, number])

  const pointsKey = stepPoints.map((p) => p.join(',')).join(';')
  const prevPointsRef = useRef(pointsKey)
  useEffect(() => {
    if (prevPointsRef.current !== pointsKey) {
      prevPointsRef.current = pointsKey
      reset()
    }
  }, [pointsKey])

  const hasArrival = destination && destination.center.join(',') !== days.at(-1)?.center.join(',')
  const markersByDay = hasArrival ? [...days, destination] : days
  const points = [origin, ...markersByDay.map((d) => d.center)]
  const localPoints = stepPoints.length > 0 ? stepPoints : [days[index].center]
  const bounds = local ? localPoints : !mock && route?.length ? [...points, ...route] : points
  const base = bounds.map((p) => project(p, 256))
  const range = (i: number) =>
    Math.max(...base.map((a) => a[i])) - Math.min(...base.map((a) => a[i]))
  const rx = range(0)
  const ry = range(1)
  const fitLevel =
    rx > 0 || ry > 0
      ? Math.floor(Math.log2(Math.min(rx > 0 ? (width - 60) / rx : Infinity, ry > 0 ? (height - 91) / ry : Infinity)))
      : 14

  const baseLevel = local ? Math.min(14, fitLevel) : Math.min(13, fitLevel)
  const level = Math.max(1, Math.min(18, baseLevel + zoom))
  const size = 256 * 2 ** level
  const center = [0, 1].map((i) => (Math.min(...base.map((p) => p[i])) + range(i) / 2) * 2 ** level)
  const [cx, cy] = mock ? (local ? [1615, 1570] : [1391, 597]) : center
  const factor = mock ? (local ? 0.455 : 0.22) * 1.5 ** zoom : 1
  const pos = ([x, y]: number[]) => [
    width / 2 + (x - cx) * factor + offset[0],
    height / 2 + (y - cy) * factor + offset[1],
  ]
  const style = (p: number[]) => {
    const [x, y] = pos(p)
    return { left: (x / width) * 100 + '%', top: (y / height) * 100 + '%' }
  }
  const columns = Math.ceil(width / 256) + 2
  const rows = Math.ceil(height / 256) + 2
  const tiles = Array.from({ length: columns * rows }, (_, i) => [
    Math.floor((cx - offset[0] - width / 2) / 256) + (i % columns),
    Math.floor((cy - offset[1] - height / 2) / 256) + Math.floor(i / columns),
  ])
  const markers = local
    ? places.map((p) => p.point && project(p.point, size))
    : mock
      ? road.cities
      : points.map((p) => project(p, size))
  if (mock && local) {
    const mockCoords: Record<string, number[]> = {
      'The Loop': [1470, 1782],
      'Chicago Riverfront': [1298, 1528],
      'Millennium Park': [1610, 1660],
      'Jazz at Navy Pier': [1990, 1380],
      'River North market': [1440, 1320],
      'Lakefront Trail North': [1837, 1300],
    }
    places.forEach((p, i) => {
      if (mockCoords[p.name]) {
        markers[i] = mockCoords[p.name]
      }
    })
  }
  let vanPoints = !local && animateVan
    ? mock
      ? `${road.past} ${road.future}`.match(/-?\d+(?:\.\d+)?,-?\d+(?:\.\d+)?/g)!.map((point) => pos(point.split(',').map(Number)))
      : (route?.length ? route : points).map((point) => pos(project(point, size)))
    : []
  if (stopVanAtCurrentDay && vanPoints.length > 0) {
    // Match each day's waypoint in order, including routes that return to the origin.
    let end = 0
    for (let day = 0; day <= Math.min(index, days.length - 1); day++) {
      const target = pos(mock ? road.cities[day + 1] : project(days[day].center, size))
      let nearest = Infinity
      for (let i = end; i < vanPoints.length; i++) {
        const distance = Math.hypot(vanPoints[i][0] - target[0], vanPoints[i][1] - target[1])
        if (distance < nearest) {
          nearest = distance
          end = i
        }
      }
    }
    const target = pos(mock ? road.cities[index + 1] : project(days[index].center, size))
    vanPoints = [...vanPoints.slice(0, end + 1), target]
  }
  const vanPath = vanPoints.map((point, i) => `${i ? 'L' : 'M'}${point.join(',')}`).join(' ')
  const interpolateRoute = (path: number[][], amount: number | undefined) => {
    if (amount === undefined || path.length < 2) return path
    const lengths = path.slice(1).map((point, i) => Math.hypot(point[0] - path[i][0], point[1] - path[i][1]))
    let remaining = Math.max(0, Math.min(1, amount)) * lengths.reduce((sum, length) => sum + length, 0)
    const result = [path[0]]
    for (let i = 0; i < lengths.length && remaining > 0; i++) {
      const segmentLength = lengths[i]
      if (remaining >= segmentLength) result.push(path[i + 1])
      else if (segmentLength > 0) result.push(path[i].map((value, axis) => value + (path[i + 1][axis] - value) * remaining / segmentLength))
      remaining -= segmentLength
    }
    return result
  }
  const progressedRoute = !local && progress !== undefined
    ? interpolateRoute((route?.length ? route : points).map(point => project(point, size)), progress)
    : []
  return (
    <div className="atlas" ref={containerRef}>
      <svg
        ref={svgRef}
        className="tiles"
        viewBox={`0 0 ${width} ${height}`}
        preserveAspectRatio="xMidYMid meet"
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId)
          drag.current = [e.clientX, e.clientY, ...offset]
        }}
        onPointerMove={(e) => {
          if (!e.currentTarget.hasPointerCapture(e.pointerId)) return
          const [x, y, a, b] = drag.current
          move([
            a + ((e.clientX - x) * width) / e.currentTarget.clientWidth,
            b + ((e.clientY - y) * height) / e.currentTarget.clientHeight,
          ])
        }}
      >
        <g transform={`translate(${pos([0, 0]).join(' ')}) scale(${factor})`}>
          {mock ? (
            <image
              href={local ? '/journal/chicago.webp' : '/journal/route.webp'}
              x={local ? 256 : -256}
              y={local ? 384 : -1280}
              width={local ? 2560 : 3072}
              height={local ? 2400 : 3584}
            />
          ) : (
            tiles.map(
              ([x, y]) =>
                y >= 0 &&
                y < 2 ** level &&
                x >= 0 &&
                x < 2 ** level && (
                  <image
                    key={x + '-' + y}
                    href={`https://tile.openstreetmap.org/${level}/${x}/${y}.png`}
                    x={x * 256}
                    y={y * 256}
                    width="257"
                    height="257"
                  />
                ),
            )
          )}
        </g>
        {radar && (
          <RadarLayer
            key={[level, cx, cy, ...offset, refresh].join(':')}
            x={cx - offset[0]}
            y={cy - offset[1]}
            size={size}
            width={width}
            height={height}
          />
        )}
        <g transform={`translate(${pos([0, 0]).join(' ')}) scale(${factor})`}>
          {mock
            ? (local ? [road.mtPast, road.mtFuture] : [road.past, road.future]).map((d, i) => (
                <path
                  key={i}
                  d={d}
                  fill="none"
                  stroke="#b43e1e"
                  strokeDasharray={i ? '6 6' : undefined}
                  strokeWidth="3.5"
                  vectorEffect="non-scaling-stroke"
                />
              ))
            : !local && (
                <polyline
                  points={(route ?? points).map((p) => project(p, size).join(',')).join(' ')}
                  stroke="#ac4023"
                  strokeWidth="3"
                  fill="none"
                  strokeDasharray={route ? '' : '5 6'}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              )}
          {progressedRoute.length > 1 && (
            <polyline points={progressedRoute.map((p) => p.join(',')).join(' ')} fill="none" stroke="#176b50" strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" opacity=".9" />
          )}
        </g>
        {animateVan && progressedRoute.length > 0 && (
          <g role="img" aria-label="Estimated route position" transform={`translate(${pos(progressedRoute[progressedRoute.length - 1]).join(' ')})`}>
            <NV200 />
          </g>
        )}
        {!progressedRoute.length && vanPoints.length > 1 && (
          <g className="route-van" role="img" aria-label="NV200 van route animation" pointerEvents="none">
            <title>NV200 · route preview</title>
            <g className="route-van-moving" key={vanPath}>
              <animateMotion path={vanPath} dur="40s" repeatCount={stopVanAtCurrentDay ? 1 : 'indefinite'} fill="freeze" rotate="auto" calcMode="paced" />
              <NV200 />
            </g>
            <g className="route-van-still" transform={`translate(${vanPoints[stopVanAtCurrentDay ? vanPoints.length - 1 : 0].join(' ')})`}>
              <NV200 />
            </g>
          </g>
        )}
      </svg>
      {mock && local && (
        <>
          <b style={style([1380, 1640])}>Chicago</b>
          <em style={style([1940, 1570])}>Lake Michigan</em>
          <small style={style([1440, 1400])}>RIVER NORTH</small>
        </>
      )}
      {markers.map((p, i) => {
        if (!p) return null
        const name = local ? places[i].name : i ? markersByDay[i - 1]?.city ?? 'Route stop' : overview?.originName ?? 'Start'
        const kind = local ? places[i].kind : 'city'
        const here = local ? mock && name === 'The Loop' : i === index + 1
        const Icon = here ? Bus : kind === 'trail' ? Bike : kind === 'event' ? Music2 : MapPin
        return (
          <button
            type="button"
            key={i}
            style={style(p)}
            aria-haspopup={overview && !local ? 'dialog' : undefined}
            className={'pin ' + kind + (here ? ' here' : '')}
            aria-label={name}
            title={name}
            onClick={() => (local ? pick(i) : overview ? overview.showSpot(i) : visit(Math.min(days.length - 1, Math.max(0, i - 1))))}
          >
            {(local || here || overview) && <Icon size={18} />}
            {!local && (overview || here || !i || i === markersByDay.length) && <span
              className={here || !i || i === markersByDay.length ? undefined : 'spot-name'}
              style={overview ? { left: '50%', translate: '-50% 0', maxWidth: 160, width: 'max-content', whiteSpace: 'normal', marginLeft: Math.max(86 - pos(p)[0], Math.min(0, width - pos(p)[0] - 86)) } : undefined}
            >{name}</span>}
          </button>
        )
      })}
      <div className="map-options">
        <Tabs
          value={mode}
          onValueChange={(v) => {
            setMode(v)
            reset()
          }}
        >
          <TabsList aria-label="Map">
            <TabsTrigger value="route">
              <Route />
              Route
            </TabsTrigger>
            <TabsTrigger value="nearby">
              <Compass />
              Nearby
            </TabsTrigger>
          </TabsList>
        </Tabs>
        <button
          type="button"
          aria-pressed={radar}
          onClick={() => {
            if (demo && (!local || index === 1)) reset()
            setRadar(!radar)
          }}
        >
          <Radar size={16} />
          Radar
        </button>
      </div>
      <div className="zoom">
        {!progressedRoute.length && vanPoints.length > 1 && (
          <button
            type="button"
            className="route-van-toggle"
            aria-label={vanPaused ? 'Play van animation' : 'Pause van animation'}
            onClick={() => setVanPaused((paused) => !paused)}
          >
            {vanPaused ? <Play size={18} /> : <Pause size={18} />}
          </button>
        )}
        {[Plus, Minus, LocateFixed].map((Icon, i) => (
          <button
            key={i}
            aria-label={['Zoom in', 'Zoom out', 'Recenter'][i]}
            onClick={() => {
              if (i === 2) {
                reset()
              } else {
                move([0, 0])
                const minZ = mock ? 0 : 1 - baseLevel
                const maxZ = mock ? 5 : 18 - baseLevel
                setZoom((z) => Math.min(maxZ, Math.max(minZ, z + (i ? -1 : 1))))
              }
            }}
          >
            <Icon size={18} />
          </button>
        ))}
      </div>
      <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">
        © OpenStreetMap {mock ? '· OpenFreeMap · OSRM' : route ? '· Google' : ''}
      </a>
    </div>
  )
}

// A flat roof view of the compact NV200, facing right along the motion path.
function NV200() {
  return (
    <g stroke="#263a3b" strokeWidth="1.2" strokeLinejoin="round">
      <rect x="-12" y="-10" width="7" height="4" rx="1" fill="#263a3b" />
      <rect x="7" y="-10" width="6" height="4" rx="1" fill="#263a3b" />
      <rect x="-12" y="6" width="7" height="4" rx="1" fill="#263a3b" />
      <rect x="7" y="6" width="6" height="4" rx="1" fill="#263a3b" />
      <path d="M-17-8 Q-19 0-17 8 H11 Q18 8 19 3 V-3 Q18-8 11-8Z" fill="#faf8ef" />
      <path d="M7-6 12-5 Q15 0 12 5 L7 6Z" fill="#82afb2" />
      <rect x="-13" y="-5" width="17" height="10" rx="2" fill="#e6e3d8" />
      <path d="M-17-4V4 M-13 0H4" fill="none" stroke="#b6bbb3" />
      <path d="M16-5V-2 M16 2V5" stroke="#edc776" strokeWidth="2" />
      <path d="M-17-6V-4 M-17 4V6" stroke="#b44e37" strokeWidth="2" />
    </g>
  )
}
