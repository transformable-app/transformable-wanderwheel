import { useState, useRef, useEffect } from 'react'
import {
  Compass,
  Radar,
  Route,
  Minus,
  Plus,
  LocateFixed,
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
  planned?: boolean
  destination?: {city:string;center:number[]}
  days: { city: string; center: number[] }[]
  index: number
  places: Place[]
  visit: (i: number) => void
  pick: (i: number) => void
  origin: number[]
  route?: number[][]
}
const project = ([x, y]: number[], size: number) => [
  ((x + 180) / 360) * size,
  ((1 - Math.asinh(Math.tan((y * Math.PI) / 180)) / Math.PI) / 2) * size,
]
export function JournalMap({
  demo,
  planned,
  days,
  destination,
  index,
  places,
  visit,
  pick,
  origin,
  route,
}: Props) {
  const startOnRoute = demo ? index !== 1 : planned && index === 0
  const [mode, setMode] = useState(startOnRoute ? 'route' : 'nearby')
  const local = mode === 'nearby'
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
      ? Math.floor(Math.log2(Math.min(rx > 0 ? 480 / rx : Infinity, ry > 0 ? 215 / ry : Infinity)))
      : 14

  const baseLevel = local ? Math.min(14, fitLevel) : Math.min(13, fitLevel)
  const level = Math.max(1, Math.min(18, baseLevel + zoom))
  const size = 256 * 2 ** level
  const center = [0, 1].map((i) => (Math.min(...base.map((p) => p[i])) + range(i) / 2) * 2 ** level)
  const [cx, cy] = mock ? (local ? [1615, 1570] : [1391, 597]) : center
  const factor = mock ? (local ? 0.455 : 0.22) * 1.5 ** zoom : 1
  const pos = ([x, y]: number[]) => [
    270 + (x - cx) * factor + offset[0],
    153 + (y - cy) * factor + offset[1],
  ]
  const style = (p: number[]) => {
    const [x, y] = pos(p)
    return { left: x / 5.4 + '%', top: y / 3.06 + '%' }
  }
  const tiles = Array.from({ length: 20 }, (_, i) => [
    Math.floor((cx - offset[0]) / 256) - 2 + (i % 5),
    Math.floor((cy - offset[1]) / 256) - 1 + Math.floor(i / 5),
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
  return (
    <div className="atlas">
      <svg
        className="tiles"
        viewBox="0 0 540 306"
        preserveAspectRatio="none"
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId)
          drag.current = [e.clientX, e.clientY, ...offset]
        }}
        onPointerMove={(e) => {
          if (!e.currentTarget.hasPointerCapture(e.pointerId)) return
          const [x, y, a, b] = drag.current
          move([
            a + ((e.clientX - x) * 540) / e.currentTarget.clientWidth,
            b + ((e.clientY - y) * 306) / e.currentTarget.clientHeight,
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
        </g>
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
        const name = local ? places[i].name : i ? markersByDay[i - 1].city : 'Start'
        const kind = local ? places[i].kind : 'city'
        const here = local ? mock && name === 'The Loop' : i === index + 1
        const Icon = here ? Bus : kind === 'trail' ? Bike : kind === 'event' ? Music2 : MapPin
        return (
          <button
            type="button"
            key={i}
            style={style(p)}
            className={'pin ' + kind + (here ? ' here' : '')}
            aria-label={name}
            title={name}
            onClick={() => (local ? pick(i) : visit(Math.min(days.length - 1, Math.max(0, i - 1))))}
          >
            {(local || here) && <Icon size={18} />}
            {!local && (here || !i || i === markersByDay.length) && <span>{name}</span>}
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
