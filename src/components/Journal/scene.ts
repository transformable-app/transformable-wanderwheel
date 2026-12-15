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
