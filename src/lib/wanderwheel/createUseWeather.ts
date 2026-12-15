import { bucketForWeatherCode, type WeatherBucket } from './weatherCodes'

export type WeatherConditions = {
  key: string
  kind: WeatherBucket
  night: boolean
  temp: number
}

export type CachedWeather = WeatherConditions & { expires: number }

export type WeatherStorage = {
  get: (locationKey: string) => Promise<CachedWeather | null>
  set: (locationKey: string, value: CachedWeather) => Promise<void>
}

const refreshMs = 15 * 60_000
const maxOfflineAgeMs = 24 * 60 * 60_000

type EffectHook = (effect: () => void | (() => void), deps: readonly unknown[]) => void

// Metro and Next use separate React installations. Bind hooks from the calling app.
export function createUseWeather(
  {
    useEffect,
    useLayoutEffect,
    useState,
  }: {
    useEffect: EffectHook
    useLayoutEffect: EffectHook
    useState: typeof import('react').useState
  },
  storage?: WeatherStorage,
) {
  return function useWeather(point?: readonly number[]) {
    const [cache, setCache] = useState<Map<string, CachedWeather>>(() => new Map())
    const [failedKey, setFailedKey] = useState('')

    const valid = point?.length === 2 && point.every(Number.isFinite)
    const locationKey = valid
      ? `latitude=${point![1].toFixed(3)}&longitude=${point![0].toFixed(3)}`
      : ''

    useEffect(() => {
      setFailedKey('')
      if (!locationKey) return
      const controller = new AbortController()

      if (storage) {
        void storage
          .get(locationKey)
          .then((persisted) => {
            if (!persisted || controller.signal.aborted) return
            setCache((previous) => {
              if (previous.has(locationKey)) return previous
              const next = new Map(previous)
              next.set(locationKey, persisted)
              return next
            })
          })
          .catch(() => {})
      }

      const update = async () => {
        try {
          const response = await fetch(
            `https://api.open-meteo.com/v1/forecast?${locationKey}&current=temperature_2m,weather_code,is_day&temperature_unit=fahrenheit`,
            { signal: controller.signal, referrerPolicy: 'no-referrer' },
          )
          if (!response.ok) throw new Error('Weather fetch failed')
          const { current } = await response.json()
          if (
            !Number.isFinite(current?.temperature_2m) ||
            !Number.isInteger(current?.weather_code) ||
            ![0, 1].includes(current?.is_day)
          ) {
            throw new Error('Invalid weather payload')
          }
          if (!controller.signal.aborted) {
            const conditions: CachedWeather = {
              expires: Date.now() + refreshMs,
              key: locationKey,
              kind: bucketForWeatherCode(current.weather_code),
              night: current.is_day === 0,
              temp: Math.round(current.temperature_2m),
            }
            setCache((previous) => {
              const next = new Map(previous)
              next.set(locationKey, conditions)
              return next
            })
            setFailedKey('')
            void storage?.set(locationKey, conditions).catch(() => {})
          }
        } catch {
          if (!controller.signal.aborted) setFailedKey(locationKey)
        }
      }

      void update()
      const timer = setInterval(update, refreshMs)
      return () => {
        controller.abort()
        clearInterval(timer)
      }
    }, [locationKey])

    const cached = cache.get(locationKey)
    const now = Date.now()
    const isFresh = Boolean(cached && cached.expires > now)
    const isOfflineFallback = Boolean(
      cached &&
        failedKey === locationKey &&
        now - (cached.expires - refreshMs) < maxOfflineAgeMs,
    )
    const weather = isFresh || isOfflineFallback ? cached : undefined
    const pending = Boolean(locationKey && !weather && failedKey !== locationKey)

    // Keep the poster stable during a lookup without carrying over another city's readings.
    const [lastSky, setLastSky] = useState<Pick<WeatherConditions, 'kind' | 'night'>>()
    useLayoutEffect(() => {
      if (!pending) setLastSky(weather)
    }, [pending, weather])

    return { weather, sky: pending ? lastSky : weather, isStale: isOfflineFallback && !isFresh }
  }
}
