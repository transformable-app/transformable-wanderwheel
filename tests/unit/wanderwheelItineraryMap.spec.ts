import { describe, expect, it } from 'vitest'
import { itineraryMapKey } from '../../apps/mobile/src/lib/itineraryMapKey'

describe('itineraryMapKey', () => {
  const places = [
    { name: 'Scenic Overlook', kind: 'viewpoint', point: [-122.4, 47.2] },
    { name: 'Campground', kind: 'camp', point: [-122.3, 47.3] },
  ]
  const routeStructure = {
    dayMarkerKeys: ['Seattle0', 'Portland1'],
    routePolyline: true,
    progressPolyline: false,
    progressMarker: false,
    vanMarker: true,
  }

  it('is stable for equivalent inputs', () => {
    const first = itineraryMapKey('nearby', 2, places, true, false)
    const equivalent = itineraryMapKey(
      'nearby',
      2,
      [
        { name: 'Scenic Overlook', kind: 'viewpoint', point: [-122.4, 47.2] },
        { name: 'Campground', kind: 'camp', point: [-122.3, 47.3] },
      ],
      true,
      false,
    )

    expect(equivalent).toBe(first)
  })

  it('changes when switching nearby days', () => {
    expect(itineraryMapKey('nearby', 3, places, false, false)).not.toBe(
      itineraryMapKey('nearby', 4, places, false, false),
    )
  })

  it('changes when places load into an empty map', () => {
    expect(itineraryMapKey('nearby', 1, [], false, false)).not.toBe(
      itineraryMapKey('nearby', 1, places, false, false),
    )
  })

  it('changes when marker order changes', () => {
    expect(itineraryMapKey('nearby', 1, places, false, false)).not.toBe(
      itineraryMapKey('nearby', 1, [...places].reverse(), false, false),
    )
  })

  it('changes when the map mode changes', () => {
    expect(itineraryMapKey('route', 1, places, false, false)).not.toBe(
      itineraryMapKey('nearby', 1, places, false, false),
    )
  })

  it('changes when route day marker keys change', () => {
    expect(itineraryMapKey('route', 0, [], false, false, routeStructure)).not.toBe(
      itineraryMapKey('route', 0, [], false, false, {
        ...routeStructure,
        dayMarkerKeys: ['Seattle0', 'Tacoma1'],
      }),
    )
  })

  it.each([
    ['route polyline', 'routePolyline'],
    ['progress polyline', 'progressPolyline'],
    ['progress marker', 'progressMarker'],
    ['van marker', 'vanMarker'],
  ] as const)('changes when %s presence changes', (_label, field) => {
    expect(itineraryMapKey('route', 0, [], false, false, routeStructure)).not.toBe(
      itineraryMapKey('route', 0, [], false, false, {
        ...routeStructure,
        [field]: !routeStructure[field],
      }),
    )
  })

  it('stays stable across continuous route and van position updates', () => {
    const before = itineraryMapKey('route', 0, [], false, true, routeStructure)
    const after = itineraryMapKey('route', 0, [], false, true, {
      ...routeStructure,
      // Position and heading are intentionally absent from the structural key.
    })

    expect(after).toBe(before)
  })

  it.each([
    ['radar', true, false],
    ['live', false, true],
  ] as const)('changes when the %s setting toggles', (_setting, radar, live) => {
    const toggledRadar = _setting === 'radar' ? !radar : radar
    const toggledLive = _setting === 'live' ? !live : live

    expect(itineraryMapKey('nearby', 1, places, radar, live)).not.toBe(
      itineraryMapKey('nearby', 1, places, toggledRadar, toggledLive),
    )
  })
})
