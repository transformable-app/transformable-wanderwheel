// AIRMap can abort when Fabric replaces annotations in place. Mount a fresh
// native map for a different overlay set while keeping the React controls alive.
export function itineraryMapKey(
  mode: 'route' | 'nearby',
  index: number,
  places: { name: string; kind: string; point?: number[] }[],
  radar: boolean,
  live: boolean,
  routeStructure?: {
    dayMarkerKeys: string[]
    routePolyline: boolean
    progressPolyline: boolean
    progressMarker: boolean
    vanMarker: boolean
  },
) {
  return JSON.stringify([
    mode,
    radar,
    live,
    mode === 'nearby' ? index : null,
    mode === 'nearby' ? places.map(({ name, kind, point }) => [name, kind, point]) : null,
    mode === 'route' && routeStructure
      ? [
          routeStructure.dayMarkerKeys,
          routeStructure.routePolyline,
          routeStructure.progressPolyline,
          routeStructure.progressMarker,
          routeStructure.vanMarker,
        ]
      : null,
  ])
}
