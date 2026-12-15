import * as React from 'react'
import { createUseWeather } from '@web/lib/wanderwheel/createUseWeather'

export const useWeather = createUseWeather(React)
export type { WeatherConditions } from '@web/lib/wanderwheel/createUseWeather'
