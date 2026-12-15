export const NOAA_RADAR =
  'https://mapservices.weather.noaa.gov/eventdriven/rest/services/radar/radar_base_reflectivity_time/ImageServer'
export const NOAA_WMS =
  'https://mapservices.weather.noaa.gov/eventdriven/services/radar/radar_base_reflectivity_time/ImageServer/WMSServer'
export const IEM_WMS = 'https://mesonet.agron.iastate.edu/cgi-bin/wms/nexrad/n0q-t.cgi'
export type RadarTimeline = { source: 'noaa' | 'iem'; frames: number[] }
export function supportsIEM(longitude: number, latitude: number) {
  return longitude >= -126 && longitude <= -66 && latitude >= 24 && latitude <= 50
}
export function recentRadarFrames(values: number[], now: number): number[] {
  const frames = [
    ...new Set(values.filter((t) => Number.isFinite(t) && t <= now && t >= now - 2 * 3600000)),
  ].sort((a, b) => a - b)
  if (!frames.length || now - frames.at(-1)! > 20 * 60000) throw new Error('No recent radar frames')
  return frames
}
export async function getRadarTimeline(
  longitude: number,
  latitude: number,
  fallback = false,
): Promise<RadarTimeline> {
  const now = Date.now()
  async function read(url: URL) {
    const response = await fetch(url, {
      signal: AbortSignal.timeout(8000),
      redirect: 'error',
      next: { revalidate: 300 },
    })
    if (!response.ok) throw new Error('Radar unavailable')
    return response.json()
  }
  if (!fallback) {
    try {
      const url = new URL(`${NOAA_RADAR}/query`)
      url.search = new URLSearchParams({
        where: '1=1',
        geometry: `${longitude},${latitude}`,
        geometryType: 'esriGeometryPoint',
        inSR: '4326',
        spatialRel: 'esriSpatialRelIntersects',
        outFields: 'idp_validtime',
        returnGeometry: 'false',
        returnDistinctValues: 'true',
        orderByFields: 'idp_validtime',
        f: 'json',
      }).toString()
      const data = (await read(url)) as { features?: { attributes: { idp_validtime: number } }[] }
      return {
        source: 'noaa',
        frames: recentRadarFrames(data.features?.map((f) => f.attributes.idp_validtime) || [], now),
      }
    } catch {
      /* Use the regional fallback when available. */
    }
  }
  if (!supportsIEM(longitude, latitude))
    throw new Error(
      'Radar is temporarily unavailable for this place. Mesonet backup covers the contiguous US only.',
    )
  const url = new URL('https://mesonet.agron.iastate.edu/json/radar.py')
  url.search = new URLSearchParams({
    operation: 'list',
    radar: 'USCOMP',
    product: 'N0Q',
    start: new Date(now - 2 * 3600000).toISOString(),
    end: new Date(now).toISOString(),
  }).toString()
  const data = (await read(url)) as { scans?: { ts: string }[] }
  return {
    source: 'iem',
    frames: recentRadarFrames(data.scans?.map((s) => Date.parse(s.ts)) || [], now),
  }
}
