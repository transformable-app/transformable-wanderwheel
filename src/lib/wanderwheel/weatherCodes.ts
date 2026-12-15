// WMO weather interpretation codes grouped into coarse buckets. The briefing cache key uses the
// bucket (not the exact code) so a forecast shift only regenerates AI copy when conditions change
// significantly (e.g. clear -> rain).
export type WeatherBucket = 'clear' | 'cloudy' | 'fog' | 'drizzle' | 'rain' | 'snow' | 'storm'

const BUCKET_BY_CODE: Record<number, WeatherBucket> = {
  0: 'clear',
  1: 'clear',
  2: 'cloudy',
  3: 'cloudy',
  45: 'fog',
  48: 'fog',
  51: 'drizzle',
  53: 'drizzle',
  55: 'drizzle',
  56: 'drizzle',
  57: 'drizzle',
  61: 'rain',
  63: 'rain',
  65: 'rain',
  66: 'rain',
  67: 'rain',
  71: 'snow',
  73: 'snow',
  75: 'snow',
  77: 'snow',
  80: 'rain',
  81: 'rain',
  82: 'rain',
  85: 'snow',
  86: 'snow',
  95: 'storm',
  96: 'storm',
  99: 'storm',
}

export function bucketForWeatherCode(code: unknown): WeatherBucket {
  return (typeof code === 'number' && BUCKET_BY_CODE[code]) || 'cloudy'
}
