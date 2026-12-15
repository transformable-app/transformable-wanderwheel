import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'
import { Poster } from '@/components/Journal/Artwork'
import { landscape } from '@/components/Journal/scene'
import { bucketForWeatherCode } from '@/lib/wanderwheel/weatherCodes'

it('uses the route landmark until a specific landscape is selected', () => {
  const point = [-87.63, 41.89]
  expect(landscape('Chicago', point).scene).toBe(2)
  expect(landscape('Chicago', point, 'Lakefront Trail').scene).toBe(10)
  expect(landscape('Chicago', point, 'Forest Preserve').scene).toBe(7)
})

it.each([
  [0, 'skyLight'],
  [3, 'skyClouds'],
  [45, 'skyMist'],
  [51, 'skyRain'],
  [63, 'skyRain'],
  [71, 'skySnow'],
  [95, 'skyBolt'],
] as const)('renders the animated weather layer for WMO code %i', (code, layer) => {
  const svg = renderToStaticMarkup(
    createElement(Poster, { kind: bucketForWeatherCode(code), night: true }),
  )
  expect(svg).toContain('at night')
  expect(svg).toContain(layer)
  if (code !== 0) expect(svg).not.toContain('skyLight')
})
