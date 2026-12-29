import { scenerySchema, type Scenery } from '../../lib/wanderwheel/scenery'
import { cities } from './cities'

// Keep the illustrated landmarks for the original route. Other stops use
// landscape cues from their names and approximate geographic regions.
export function landscape(city: string, [lng, lat]: number[], stop = '') {
  const seed = Array.from([city, stop, lng, lat].join('|')).reduce(
    (n, char) => (Math.imul(n, 31) + char.charCodeAt(0)) >>> 0,
    0,
  )
  const landmark = cities.findIndex(
    ([name, , , x, y]) =>
      name.toLowerCase() === city.split(',')[0].trim().toLowerCase() &&
      Math.abs(lng - x) < 0.6 &&
      Math.abs(lat - y) < 0.6,
  )
  const name = stop || city
  function terrain() {
    if (/lake|beach|coast|bay\b|harbo[u]?r|ocean|waterfront|pond|river/i.test(name)) return 10
    if (/mount|peak|summit|forest|ridge|alpine|ski\b/i.test(name)) return 7
    if (/canyon|mesa|desert|badlands/i.test(name)) return 5
    if (/downtown|city center|skyline/i.test(name)) return 1
    if (landmark >= 0) return landmark + 1
    if (lng < -104 && lng > -116 && lat > 30 && lat < 37) return 6
    if (lng < -103 && lng > -125 && lat > 32 && lat < 60) return 8
    if (lng > -103 && lng < -90 && lat > 30 && lat < 50) return 4
    return [1, 4, 7, 9, 10][seed % 5]
  }
  return { scene: terrain(), variation: (seed % 81) - 40 }
}

// Only use explicit local cues. An unknown destination keeps the original poster.
export function headerScenery(
  city: string,
  stop: string | undefined,
  saved: unknown,
): Scenery | undefined {
  const name = city.split(',')[0].trim()
  const cue = stop || ''
  let scene = scenerySchema.safeParse(saved).data
  if (!scene) {
    const base: Scenery = {
      terrain: 'hills',
      horizon: 'ridges',
      water: 'none',
      vegetation: 'hardwoods',
      architecture: 'none',
      accent: 'none',
      palette: 'evergreen',
    }
    if (/^moab$/i.test(name) || /\b(mesa|desert|badlands|arches national park)\b/i.test(cue))
      scene = {
        ...base,
        terrain: 'desert',
        horizon: 'mesas',
        vegetation: 'scrub',
        palette: 'red-rock',
        accent: /moab|arches/i.test(name + ' ' + cue) ? 'rock-arch' : 'none',
      }
    else if (/^key west$/i.test(name))
      scene = {
        ...base,
        terrain: 'plains',
        horizon: 'flat',
        water: 'ocean',
        vegetation: 'palms',
        architecture: 'small-town',
        accent: 'pier',
        palette: 'coastal',
      }
    else if (/^cannon beach$/i.test(name))
      scene = {
        ...base,
        terrain: 'cliffs',
        horizon: 'sea-stacks',
        water: 'ocean',
        vegetation: 'pines',
        palette: 'coastal',
      }
    else if (/^estes park$/i.test(name))
      scene = {
        ...base,
        terrain: 'mountains',
        horizon: 'peaks',
        water: 'lake',
        vegetation: 'pines',
        architecture: 'cabins',
        palette: 'alpine',
      }
    else if (/^asheville$/i.test(name)) scene = { ...base, architecture: 'cabins' }
    else if (/^(seattle|st\.? louis)$/i.test(name))
      scene = {
        ...base,
        architecture: 'skyline',
        water: /seattle/i.test(name) ? 'lake' : 'river',
        vegetation: 'none',
        palette: 'urban',
        accent: /seattle/i.test(name) ? 'space-needle' : 'gateway-arch',
      }
    else if (/\b(lighthouse|pier|ocean|coast)\b/i.test(cue))
      scene = {
        ...base,
        terrain: 'plains',
        horizon: 'flat',
        water: 'ocean',
        vegetation: 'grass',
        palette: 'coastal',
      }
    else if (/\b(farm|farmland|windmill)\b/i.test(cue))
      scene = {
        ...base,
        terrain: 'plains',
        architecture: 'farmland',
        vegetation: 'grass',
        palette: 'prairie',
      }
  }
  if (!scene) return
  if (/\blighthouse\b/i.test(cue)) return { ...scene, accent: 'lighthouse' }
  if (/\bpier\b/i.test(cue)) return { ...scene, accent: 'pier' }
  if (/\bbridge\b/i.test(cue)) return { ...scene, accent: 'bridge' }
  if (/\bwindmill\b/i.test(cue)) return { ...scene, accent: 'windmill' }
  if (/\briver\b/i.test(cue)) return { ...scene, water: 'river' }
  if (/\blake\b/i.test(cue)) return { ...scene, water: 'lake' }
  return scene
}
