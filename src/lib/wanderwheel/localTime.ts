export function instant(date: string, time: string, zone: string) {
  const target = Date.parse(date + 'T' + time + ':00Z')
  let t = target
  for (let n = 0; n < 3; n++) {
    const local = new Date(t).toLocaleString('sv-SE', { timeZone: zone }).replace(' ', 'T')
    const diff = target - Date.parse(local + 'Z')
    if (!diff) return new Date(t).toISOString()
    t += diff
  }
  throw Error('Choose a valid local time.')
}
