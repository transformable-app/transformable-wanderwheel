import { createElement } from 'react'
import { cleanup, fireEvent, render } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { JournalMap } from '@/components/Journal/Map'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('JournalMap step bounds and zoom calculation', () => {
  const defaultDays = [
    { city: 'Philadelphia', center: [-75.17, 39.95] },
    { city: 'Tacoma', center: [-122.44, 47.25] },
  ]
  const origin = [-75.17, 39.95]

  it.each([false, true])('parks the top-map van at the selected day with demo=%s', (demo) => {
    const days = [
      { city: 'Today', center: [-100, 42] },
      { city: 'Tomorrow', center: [-122.44, 47.25] },
      ...(demo ? Array.from({ length: 8 }, (_, i) => ({ city: `Later ${i}`, center: [-122, 47] })) : []),
    ]
    const view = render(createElement(JournalMap, {
      demo,
      initialMode: 'route',
      animateVan: true,
      stopVanAtCurrentDay: true,
      days,
      index: 0,
      origin,
      route: [origin, [-90, 41], days[0].center, [-110, 44], days[1].center],
      places: [],
      visit: vi.fn(),
      pick: vi.fn(),
    }))
    const van = view.getByRole('img', { name: 'NV200 van route animation' })
    const motion = van.querySelector('animateMotion')!
    expect(motion.getAttribute('repeatCount')).toBe('1')
    expect(motion.getAttribute('fill')).toBe('freeze')
    const endpoint = motion.getAttribute('path')!.split('L').at(-1)!.split(',').map(Number)
    const pin = view.getByRole('button', { name: 'Today' })
    expect(endpoint[0] / 540 * 100).toBeCloseTo(parseFloat(pin.style.left))
    expect(endpoint[1] / 306 * 100).toBeCloseTo(parseFloat(pin.style.top))
    expect(van.querySelector('.route-van-still')?.getAttribute('transform')).toBe(`translate(${endpoint.join(' ')})`)
    if (!demo) expect(motion.getAttribute('path')?.match(/[ML]/g)).toHaveLength(4)
  })

  it('fits the actual viewport without stretching and animates the van on the route', () => {
    vi.stubGlobal('ResizeObserver', class {
      constructor(private callback: ResizeObserverCallback) {}
      observe() {
        this.callback([{ contentRect: { width: 1000, height: 360 } } as ResizeObserverEntry], this as unknown as ResizeObserver)
      }
      disconnect() {}
    })
    const view = render(createElement(JournalMap, {
      demo: false,
      initialMode: 'route',
      animateVan: true,
      days: defaultDays,
      index: 1,
      origin,
      route: [origin, [-100, 42], defaultDays[1].center],
      places: [],
      visit: vi.fn(),
      pick: vi.fn(),
    }))
    const svg = view.container.querySelector('svg.tiles')
    expect(svg?.getAttribute('viewBox')).toBe('0 0 1000 360')
    expect(svg?.getAttribute('preserveAspectRatio')).toBe('xMidYMid meet')
    const motion = view.getByRole('img', { name: 'NV200 van route animation' }).querySelector('animateMotion')
    expect(motion?.getAttribute('path')?.match(/[ML]/g)).toHaveLength(3)
    expect(motion?.getAttribute('rotate')).toBe('auto')
    fireEvent.click(view.getByRole('button', { name: 'Pause van animation' }))
    expect(view.getByRole('button', { name: 'Play van animation' })).toBeTruthy()
    fireEvent.mouseDown(view.getByRole('tab', { name: 'Nearby' }), { button: 0 })
    expect(view.queryByRole('img', { name: 'NV200 van route animation' })).toBeNull()
  })

  it.each([true, false])('shows the overview route at the last day with planned=%s', (planned) => {
    const props = {
      demo: false,
      initialMode: 'route' as const,
      planned,
      index: defaultDays.length - 1,
      days: defaultDays,
      origin,
      places: [],
      visit: vi.fn(),
      pick: vi.fn(),
    }
    const view = render(createElement(JournalMap, props))
    expect(view.getByRole('tab', { name: 'Route', selected: true })).toBeTruthy()
    expect(view.container.querySelector('.tiles polyline')?.getAttribute('stroke-dasharray')).toBe('5 6')

    // Directions arrive after the map mounts; replace the fallback with the road geometry.
    const route = [origin, [-100, 42], defaultDays[1].center]
    view.rerender(createElement(JournalMap, { ...props, route }))
    const line = view.container.querySelector('.tiles polyline')
    expect(line?.getAttribute('points')?.split(' ')).toHaveLength(route.length)
    expect(line?.getAttribute('stroke-dasharray')).toBe('')

    fireEvent.mouseDown(view.getByRole('tab', { name: 'Nearby' }), { button: 0 })
    expect(view.getByRole('tab', { name: 'Nearby', selected: true })).toBeTruthy()
    expect(view.container.querySelector('.tiles polyline')).toBeNull()
  })

  it.each([
    [true, 0, 'Route'],
    [true, 1, 'Nearby'],
    [false, 0, 'Nearby'],
  ] as const)('initializes planned=%s at index %i on %s', (planned, index, name) => {
    const props = {
      demo: false,
      planned,
      index,
      days: defaultDays,
      origin,
      places: [],
      visit: vi.fn(),
      pick: vi.fn(),
    }
    const view = render(createElement(JournalMap, props))
    expect(view.getByRole('tab', { name, selected: true })).toBeTruthy()
    fireEvent.mouseDown(view.getByRole('tab', { name: 'Nearby' }), { button: 0 })
    view.rerender(createElement(JournalMap, { ...props, route: defaultDays.map((d) => d.center) }))
    expect(view.getByRole('tab', { name: 'Nearby', selected: true })).toBeTruthy()
  })

  function getMapTileZoom(container: HTMLElement): number | null {
    const images = Array.from(container.querySelectorAll('image'))
    for (const img of images) {
      const href = img.getAttribute('href') || ''
      const match = href.match(/tile\.openstreetmap\.org\/(\d+)\//)
      if (match) return Number(match[1])
    }
    return null
  }

  function getPinPercentages(
    container: HTMLElement,
  ): { left: number; top: number; title: string }[] {
    const pins = Array.from(container.querySelectorAll<HTMLButtonElement>('button.pin'))
    return pins.map((pin) => ({
      title: pin.getAttribute('title') || '',
      left: parseFloat(pin.style.left),
      top: parseFloat(pin.style.top),
    }))
  }

  it('falls back to days[index].center at zoom 14 when no steps are planned', () => {
    const { container } = render(
      createElement(JournalMap, {
        demo: false,
        days: defaultDays,
        index: 0,
        places: [],
        visit: vi.fn(),
        pick: vi.fn(),
        origin,
      }),
    )

    const zoom = getMapTileZoom(container)
    expect(zoom).toBe(14)
  })

  it('centers on a single scheduled step at zoom 14 instead of destination', () => {
    // Suppose Day 1 center is Tacoma (destination fallback), but step is in Philadelphia
    const daysWithDestinationCenter = [
      { city: 'Day 1', center: [-122.44, 47.25] }, // Tacoma
      { city: 'Tacoma', center: [-122.44, 47.25] },
    ]
    const places = [
      {
        name: 'Liberty Bell',
        point: [-75.1503, 39.9496], // Philadelphia
        kind: 'stop',
        step: true,
      },
    ]

    const { container } = render(
      createElement(JournalMap, {
        demo: false,
        days: daysWithDestinationCenter,
        index: 0,
        places,
        visit: vi.fn(),
        pick: vi.fn(),
        origin,
      }),
    )

    const zoom = getMapTileZoom(container)
    expect(zoom).toBe(14)

    const pinCoords = getPinPercentages(container)
    expect(pinCoords).toHaveLength(1)
    expect(pinCoords[0].title).toBe('Liberty Bell')
    // Centered pin should be at approximately 50%, 50%
    expect(pinCoords[0].left).toBeCloseTo(50, 0)
    expect(pinCoords[0].top).toBeCloseTo(50, 0)
  })

  it('caps zoom at 14 when multiple steps are close together', () => {
    const places = [
      { name: 'Step 1', point: [-75.1503, 39.9496], kind: 'stop', step: true },
      { name: 'Step 2', point: [-75.152, 39.951], kind: 'stop', step: true },
    ]

    const { container } = render(
      createElement(JournalMap, {
        demo: false,
        days: defaultDays,
        index: 0,
        places,
        visit: vi.fn(),
        pick: vi.fn(),
        origin,
      }),
    )

    const zoom = getMapTileZoom(container)
    expect(zoom).toBe(14)

    const pinCoords = getPinPercentages(container)
    expect(pinCoords).toHaveLength(2)
    for (const p of pinCoords) {
      expect(p.left).toBeGreaterThan(0)
      expect(p.left).toBeLessThan(100)
      expect(p.top).toBeGreaterThan(0)
      expect(p.top).toBeLessThan(100)
    }
  })

  it('expands zoom outward to encompass steps spread across wide distances', () => {
    // Steps spanning Philadelphia to Pittsburgh (~400 km apart)
    const places = [
      { name: 'Philadelphia Start', point: [-75.1652, 39.9526], kind: 'stop', step: true },
      { name: 'Lancaster Stop', point: [-76.3055, 40.0379], kind: 'stop', step: true },
      { name: 'Harrisburg Overlook', point: [-76.8867, 40.2732], kind: 'stop', step: true },
      { name: 'Pittsburgh End', point: [-79.9959, 40.4406], kind: 'stop', step: true },
    ]

    const { container } = render(
      createElement(JournalMap, {
        demo: false,
        days: defaultDays,
        index: 0,
        places,
        visit: vi.fn(),
        pick: vi.fn(),
        origin,
      }),
    )

    const zoom = getMapTileZoom(container)
    // The zoom must expand outward to fit ~400 km within 480x215 px
    expect(zoom).toBeLessThan(10)
    expect(zoom).toBeGreaterThanOrEqual(6)

    // Every single step pin must be framed within the map viewport (0% to 100%)
    const pinCoords = getPinPercentages(container)
    expect(pinCoords).toHaveLength(4)
    for (const p of pinCoords) {
      expect(p.left).toBeGreaterThanOrEqual(5)
      expect(p.left).toBeLessThanOrEqual(95)
      expect(p.top).toBeGreaterThanOrEqual(5)
      expect(p.top).toBeLessThanOrEqual(95)
    }
  })

  it('prioritizes scheduled steps over distant nearby recommendations when computing bounds', () => {
    const places = [
      { name: 'Downtown Stop 1', point: [-87.6298, 41.8819], kind: 'stop', step: true },
      { name: 'Downtown Stop 2', point: [-87.6226, 41.8826], kind: 'stop', step: true },
      // Distant recommendation (e.g. 40 km away)
      { name: 'Distant Trail', point: [-88.1, 41.88], kind: 'trail', step: false },
    ]

    const { container } = render(
      createElement(JournalMap, {
        demo: false,
        days: [{ city: 'Chicago', center: [-87.63, 41.89] }],
        index: 0,
        places,
        visit: vi.fn(),
        pick: vi.fn(),
        origin: [-87.63, 41.89],
      }),
    )

    // Zoom should stay focused on the downtown steps (level 14) rather than pulling out for the distant suggestion
    const zoom = getMapTileZoom(container)
    expect(zoom).toBe(14)

    // All 3 markers are still rendered
    const pinCoords = getPinPercentages(container)
    expect(pinCoords).toHaveLength(3)
  })

  it('adjusts zoom with Zoom in/out and resets with Recenter', () => {
    const places = [
      { name: 'Step A', point: [-75.1652, 39.9526], kind: 'stop', step: true },
      { name: 'Step B', point: [-76.8867, 40.2732], kind: 'stop', step: true },
    ]

    const { container, getByRole } = render(
      createElement(JournalMap, {
        demo: false,
        days: defaultDays,
        index: 0,
        places,
        visit: vi.fn(),
        pick: vi.fn(),
        origin,
      }),
    )

    const initialZoom = getMapTileZoom(container)!
    expect(initialZoom).toBeLessThan(14)

    // Click Zoom in
    fireEvent.click(getByRole('button', { name: 'Zoom in' }))
    const zoomedIn = getMapTileZoom(container)!
    expect(zoomedIn).toBe(initialZoom + 1)

    // Click Zoom out
    fireEvent.click(getByRole('button', { name: 'Zoom out' }))
    const zoomedOut = getMapTileZoom(container)!
    expect(zoomedOut).toBe(initialZoom)

    // Click Recenter
    fireEvent.click(getByRole('button', { name: 'Recenter' }))
    const recentered = getMapTileZoom(container)!
    expect(recentered).toBe(initialZoom)
  })
})

it('toggles radar over Nearby and reports missing scans', async () => {
  const request = vi
    .spyOn(globalThis, 'fetch')
    .mockResolvedValue(new Response(null, { status: 503 }))
  const view = render(
    createElement(JournalMap, {
      demo: false,
      days: [{ city: 'Chicago', center: [-87.6, 41.8] }],
      index: 0,
      origin: [-87, 41],
      places: [],
      visit: vi.fn(),
      pick: vi.fn(),
    }),
  )
  const toggle = view.getByRole('button', { name: 'Radar' })
  expect(request).not.toHaveBeenCalled()
  fireEvent.click(toggle)
  expect(view.getByRole('tab', { name: 'Nearby', selected: true })).toBeTruthy()
  expect(await view.findByText('Radar unavailable here')).toBeTruthy()
  fireEvent.click(toggle)
  expect(view.queryByText('Radar unavailable here')).toBeNull()
  request.mockResolvedValueOnce(Response.json({ source: 'noaa', time: Date.now() }))
  fireEvent.click(toggle)
  await vi.waitFor(() =>
    expect(view.container.querySelector('image[href*="exportImage"]')).toBeTruthy(),
  )
})

it('parks the automatic van at the filled route endpoint, including departure', () => {
  const props = {
    demo: false, initialMode: 'route' as const, animateVan: true,
    days: [{city:'East',center:[10,0]}], index:0, origin:[0,0], route:[[0,0],[1,0],[10,0]],
    places:[],visit:vi.fn(),pick:vi.fn(),
  }
  const view = render(createElement(JournalMap, {...props,progress:0}))
  const marker = () => view.getByRole('img',{name:'Estimated route position'}).getAttribute('transform')
  const start = marker()
  expect(view.container.querySelector('animateMotion')).toBeNull()
  view.rerender(createElement(JournalMap,{...props,progress:0.5}))
  expect(marker()).not.toEqual(start)
  const fill = view.container.querySelector('polyline[stroke="#176b50"]')
  expect(fill?.getAttribute('points')?.split(' ')).toHaveLength(3)
})
