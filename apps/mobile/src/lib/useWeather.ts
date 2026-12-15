import * as React from 'react'
import { createUseWeather, type CachedWeather, type WeatherStorage } from '@web/lib/wanderwheel/createUseWeather'
import { cacheKeys, cacheStorage } from '@/cache/cacheStorage'

const mobileWeatherStorage: WeatherStorage = {
  get: async (locationKey: string) => {
    const entry = await cacheStorage.get<CachedWeather>(cacheKeys.weather(locationKey))
    return entry?.value ?? null
  },
  set: async (locationKey: string, value: CachedWeather) => {
    await cacheStorage.set(cacheKeys.weather(locationKey), value, 24 * 60 * 60_000)
  },
}

export const useWeather = createUseWeather(React, mobileWeatherStorage)
export type { WeatherConditions } from '@web/lib/wanderwheel/createUseWeather'
