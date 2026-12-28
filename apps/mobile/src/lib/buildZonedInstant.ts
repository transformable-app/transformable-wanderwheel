function partsAt(timestamp: number, timeZone: string) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date(timestamp))
  return Object.fromEntries(parts.map(({ type, value }) => [type, value]))
}

/** Convert a trip-local date and HH:mm value to an ISO instant. */
export function buildZonedInstant(dateStr: string, timeStr: string, timeZone: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) throw new Error('Invalid trip date.')
  const match = /^(\d{1,2}):(\d{2})$/.exec(timeStr.trim())
  if (!match) throw new Error('Enter a valid time.')
  const hours = Number(match[1])
  const minutes = Number(match[2])
  if (hours > 23 || minutes > 59) throw new Error('Enter a valid time.')
  const [year, month, day] = dateStr.split('-').map(Number)
  const target = Date.UTC(year, month - 1, day, hours, minutes)
  const dateCheck = new Date(target)
  if (
    dateCheck.getUTCFullYear() !== year ||
    dateCheck.getUTCMonth() !== month - 1 ||
    dateCheck.getUTCDate() !== day
  ) throw new Error('Invalid trip date.')

  let instant = target
  for (let i = 0; i < 4; i += 1) {
    const parts = partsAt(instant, timeZone)
    const represented = Date.UTC(
      Number(parts.year), Number(parts.month) - 1, Number(parts.day),
      Number(parts.hour), Number(parts.minute), Number(parts.second),
    )
    const delta = target - represented
    if (delta === 0) return new Date(instant).toISOString()
    instant += delta
  }
  throw new Error('That local time does not exist in the trip time zone.')
}
