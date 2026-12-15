import { act, renderHook } from '@testing-library/react'
import * as React from 'react'
import { afterEach, expect, it, vi } from 'vitest'
import { createUseWeather } from '@/lib/wanderwheel/createUseWeather'

const useWeather = createUseWeather(React)

afterEach(() => {
  vi.unstubAllGlobals()
})

it('holds the sky while switching days and ignores late weather responses', async () => {
  const requests: Array<(code: number) => void> = []
  vi.stubGlobal(
    'fetch',
    vi.fn(
      () =>
        new Promise<Response>((resolve) => {
          requests.push((code) =>
            resolve(
              Response.json({
                current: { temperature_2m: 45, weather_code: code, is_day: 0 },
              }),
            ),
          )
        }),
    ),
  )
  const { result, rerender, unmount } = renderHook(
    (x: number) => useWeather(x ? [x, 1] : undefined),
    { initialProps: 1 },
  )
  await act(async () => requests[0](61))
  rerender(2)
  expect(result.current.sky).toMatchObject({ kind: 'rain', night: true })
  expect(result.current.weather).toBeUndefined()
  rerender(3)
  await act(async () => requests[1](0))
  expect(result.current.sky?.kind).toBe('rain')
  await act(async () => requests[2](71))
  expect(result.current.weather?.kind).toBe('snow')
  rerender(1)
  expect(result.current.weather?.kind).toBe('rain')
  rerender(0)
  expect(result.current.sky).toBeUndefined()
  expect(requests).toHaveLength(4)
  unmount()
})
