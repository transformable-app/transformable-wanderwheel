import type { Scenery } from '../../lib/wanderwheel/scenery'

// Sky, distant relief, foothills, silhouettes, ground and reflections.
const colors = {
  alpine: ['#94c8d7', '#819ab4', '#446886', '#193d49', '#a2ad89', '#5dabb4'],
  coastal: ['#7ccbd3', '#84adad', '#487e81', '#184954', '#ecc78d', '#3bb5b6'],
  'red-rock': ['#ffbc73', '#db8254', '#ad4e36', '#69382f', '#d99c62', '#639e99'],
  prairie: ['#ffd481', '#cf9f59', '#a27d43', '#454932', '#dcb85e', '#72a7a2'],
  evergreen: ['#ffbc89', '#7e9e98', '#497974', '#163f41', '#91aa71', '#589e99'],
  urban: ['#f7ad80', '#898da1', '#505f7d', '#23394a', '#9baa85', '#5d99ad'],
}
const horizons = {
  flat: 'M-60 138Q120 121 320 134T660 124',
  ridges: 'M-60 118Q53 31 166 94T354 82T531 87L660 51',
  peaks: 'M-60 130L94 81L149 93L228 26L300 87L336 70L375 102L420 57L510 103L564 74L660 129',
  mesas: 'M-60 136L90 113L121 57H189L205 99L301 126L391 75H449L475 112L590 85H660',
  'sea-stacks': 'M-60 157H100L131 99L143 96L164 66L191 79L223 155H426L447 109L465 117L477 155H660',
}
const terrain = {
  plains: 'M0 142Q185 116 340 138T600 130',
  hills: 'M0 93Q106 66 216 121T440 110T600 95',
  mountains: 'M0 78L110 104L159 90L282 143L432 93L488 115L600 72',
  desert: 'M0 100L102 116L168 114L249 143L383 123L448 129L600 91',
  cliffs: 'M0 86L73 96L97 144L189 150H461L495 119L521 111L544 77L600 67',
}
const plants = {
  none: '',
  pines: 'M-3 0V-15L-25-10L-11-35L-20-30L-7-57L-14-52L0-100L14-52L7-57L20-30L11-35L25-10L3-15V0Z',
  palms:
    'M-5 0Q9-38 0-75Q-22-68-32-46Q-33-72-9-79Q-29-83-44-69Q-31-94-6-84Q-22-97-27-99Q-11-102 2-86Q20-106 34-94Q19-92 10-82Q34-88 43-65Q26-77 9-76Q29-63 23-45Q15-64 5-71Q15-38 3 0Z',
  hardwoods: 'M-4 0V-34C-43-22-48-67-25-72C-29-108 23-109 25-76C54-57 33-24 5-34L4 0Z',
  cactus:
    'M-6 0V-36Q-27-36-27-51V-71Q-22-79-17-71V-54Q-17-47-6-47V-94Q0-105 6-94V-61Q17-61 17-70V-80Q22-88 27-80V-66Q27-50 6-50V0Z',
  scrub: 'M-32 0Q-77-25-27-19Q-36-53 0-29Q26-54 31-22Q71-21 32 0Z',
  grass: 'M-25 0L-45-33L-11-9L-15-49L1-15L24-43L13-11L44-23L22 0Z',
}
// Local origin is the foot of the landmark at the shoreline.
const accents = {
  none: '',
  bridge: 'M-133 0V-6H-90V-66H-84Q0 26 84-66H90V-6H133V0H81V-6H-81V0ZM-84-6H84V-59Q0 31-84-59Z',
  lighthouse: 'M-17 0L-8-68H8L17 0ZM-13-69V-74H-9V-86L0-95L9-86V-74H13V-69Z',
  windmill:
    'M-5 0L-2-74L-42-57L-48-67L-4-77L-22-117L-11-121L0-80L41-97L45-85L4-76L20-36L10-33L2-71L5 0Z',
  pier: 'M-90 0V-7H84V0H65V24H60V0H23V24H18V0H-23V24H-28V0H-65V24H-70V0Z',
  'rock-arch': 'M-78 0L-58-28L-48-69L-24-87L15-90L48-73L61-24L82 0H31Q39-66 0-67Q-39-66-30 0Z',
  'water-tower': 'M-18 0L-12-51L-23-60V-86L0-96L23-86V-60L12-51L18 0H14L8-50H-8L-14 0Z',
  'gateway-arch': 'M-66 0C-24-166 24-166 66 0H54C22-154-22-154-54 0Z',
  'space-needle': 'M-14 0L-3-78L-24-86L-16-92H-6L0-121L5-92H16L24-86L3-78L14 0H8L0-61L-8 0Z',
}
type Layer = { d: string; fill: string; transform?: string }
export function sceneryLayers(
  s: Scenery,
  variation: number,
  night: boolean,
  cloudy: boolean,
  snow: boolean,
) {
  const [sky, far, mid, ink, ground, water] = night
    ? ['#213353', '#3b5268', '#273c51', '#112339', '#354758', '#344e62']
    : cloudy
      ? ['#99b7c0', '#789194', '#496e74', '#204b48', '#91a28e', '#62969b']
      : colors[s.palette]
  const paths: Layer[] = []
  function add(d: string, fill: string, transform?: string) {
    if (d) paths.push({ d, fill, transform })
  }
  const shift = 'translate(' + variation + ' 0)'
  add(horizons[s.horizon] + 'V170H-60Z', far, shift)
  if (s.horizon === 'peaks')
    add(
      'M165 80L228 26L275 66L239 51L243 65L224 47L196 76L206 57ZM392 85L420 57L450 72L418 68Z',
      night ? '#819ab4' : '#fff2d5',
      shift,
    )
  add(terrain[s.terrain] + 'V175H0Z', mid)
  const random = (i: number) => (1 + Math.sin(i * 73 + variation)) / 2
  if (s.architecture === 'skyline') {
    for (let i = 0; i < 26; i++) {
      const x = i * 24,
        y = Math.round(136 - random(i) * 67)
      add('M' + x + ' 151V' + y + 'h22V151Z', ink)
      add(
        'M' + (x + 4) + ' ' + (y + 5) + 'h4v4h-4ZM' + (x + 13) + ' ' + (y + 5) + 'h4v4h-4Z',
        night ? '#ffcd77' : far,
      )
    }
  } else if (s.architecture !== 'none') {
    const farm = s.architecture === 'farmland'
    const count = farm ? 1 : s.architecture === 'cabins' ? 3 : 10
    for (let i = 0; i < count; i++) {
      const x = farm ? 403 : 65 + i * (500 / count) + random(i) * 23
      const t = 'translate(' + x + ' 151) scale(' + (farm ? 1.4 : 0.55 + random(i) * 0.48) + ')'
      add(
        farm ? 'M-24 0V-24L-14-39H14L24-24V0ZM29 0V-42Q36-56 43-42V0Z' : 'M-19 0V-21L0-37L19-21V0Z',
        ink,
        t,
      )
      add('M-5 0V-15H5V0Z', night ? '#ffcd77' : far, t)
    }
  }
  const plant = (x: number, y: number, size: number) =>
    add(plants[s.vegetation], ink, 'translate(' + x + ' ' + y + ') scale(' + size + ')')
  for (let i = 0; i < 24; i++) plant(i * 26, 151, 0.1 + random(i) * 0.27)
  add('M0 150H600V207H0Z', snow ? '#fff6e0' : ground)
  if (s.water !== 'none') {
    const river = s.water === 'river'
    add(
      river
        ? 'M82 150H251Q442 162 341 172T517 206H199Q80 188 248 173T82 150Z'
        : 'M0 150H600V206H0Z',
      water,
    )
    if (!river)
      for (let i = 0; i < 23; i++)
        add(
          'M' +
            ((i * 73) % 600) +
            ' ' +
            (154 + ((i * 7) % 33)) +
            'h' +
            (12 + ((i * 17) % 55)) +
            'v2h-' +
            (12 + ((i * 17) % 55)) +
            'Z',
          night ? mid : s.water === 'ocean' ? '#bce6dc' : '#ffdfae',
        )
  }
  add(
    accents[s.accent],
    s.accent === 'rock-arch' ? mid : ink,
    'translate(' + (s.accent === 'bridge' ? 300 : 188 + variation / 2) + ' 151)',
  )
  const scale = s.vegetation === 'scrub' || s.vegetation === 'grass' ? 0.42 : 1
  for (const x of [86, 120, 492, 531, 576])
    plant(x + variation / 3, 201, scale * (0.63 + random(x) * 0.93))
  return { sky, paths }
}
