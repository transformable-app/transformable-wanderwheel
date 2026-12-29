import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'
import { Poster } from '@/components/Journal/Artwork'
import { headerScenery, landscape } from '@/components/Journal/scene'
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

it('keeps legacy scenes for missing or malformed data and applies stop cues without mutating the day', () => {
  expect(headerScenery('Chicago', undefined, { palette: 'unknown' })).toBeUndefined()
  const saved = headerScenery('Moab', undefined, undefined)!
  expect(saved.accent).toBe('rock-arch')
  expect(headerScenery('Moab', 'Colorado River', saved)).toEqual({ ...saved, water: 'river' })
  expect(saved.water).toBe('none')
  const render = (city: string) =>
    renderToStaticMarkup(
      createElement(Poster, {
        scenery: headerScenery(city, undefined, undefined),
        kind: 'storm',
        night: true,
      }),
    )
  expect(render('Moab')).toContain('skyBolt')
  expect(render('Moab')).not.toEqual(render('Key West'))
  expect(render('Moab')).toEqual(render('Moab'))
})
