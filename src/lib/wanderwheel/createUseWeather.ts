import { bucketForWeatherCode, type WeatherBucket } from './weatherCodes'

export type WeatherConditions = {
  key: string
  kind: WeatherBucket
  night: boolean
  temp: number
}

const refreshMs = 15 * 60_000

type EffectHook = (effect: () => void | (() => void), deps: readonly unknown[]) => void

// Metro and Next use separate React installations. Bind hooks from the calling app.
export function createUseWeather({
  useEffect,
  useLayoutEffect,
  useState,
}: {
  useEffect: EffectHook
  useLayoutEffect: EffectHook
  useState: typeof import('react').useState
}) {
  return function useWeather(point?: readonly number[]) {
    const [cache, setCache] = useState<Map<string, WeatherConditions & { expires: number }>>(
      () => new Map(),
    )
    const [failedKey, setFailedKey] = useState('')

    const valid = point?.length === 2 && point.every(Number.isFinite)
    const locationKey = valid
      ? `latitude=${point![1].toFixed(3)}&longitude=${point![0].toFixed(3)}`
      : ''

    useEffect(() => {
      setFailedKey('')
      if (!locationKey) return
      const controller = new AbortController()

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
            const conditions = {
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
    const weather = cached && cached.expires > Date.now() ? cached : undefined
    const pending = Boolean(locationKey && !weather && failedKey !== locationKey)

    // Keep the poster stable during a lookup without carrying over another city's readings.
    const [lastSky, setLastSky] = useState<Pick<WeatherConditions, 'kind' | 'night'>>()
    useLayoutEffect(() => {
      if (!pending) setLastSky(weather)
    }, [pending, weather])

    return { weather, sky: pending ? lastSky : weather }
  }
}
