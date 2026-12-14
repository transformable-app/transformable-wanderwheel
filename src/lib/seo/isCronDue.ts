const matches = (value: number, expression: string, max: number) => {
  if (expression === '*') return true
  return expression.split(',').some((part) => {
    if (part.startsWith('*/')) {
      const step = Number(part.slice(2))
      return Number.isFinite(step) && step > 0 && value % step === 0
    }
    if (part.includes('-')) {
      const [start, end] = part.split('-').map(Number)
      return value >= start && value <= Math.min(end, max)
    }
    return Number(part) === value
  })
}

export const isCronDue = (cron: string | null | undefined, now = new Date(), lastRunAt?: string | null, timezone = 'UTC') => {
  if (!cron) return true
  const fields = cron.trim().split(/\s+/)
  if (fields.length !== 5) return false
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: timezone, minute: 'numeric', hour: 'numeric', day: 'numeric', month: 'numeric', weekday: 'short', hour12: false }).formatToParts(now)
  const get = (type: string) => Number(parts.find((part) => part.type === type)?.value)
  const weekday = get('weekday') || ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(parts.find((part) => part.type === 'weekday')?.value || '')
  const due = matches(get('minute'), fields[0], 59) && matches(get('hour'), fields[1], 23) && matches(get('day'), fields[2], 31) && matches(get('month'), fields[3], 12) && matches(weekday, fields[4], 6)
  if (!due || !lastRunAt) return due
  return now.getTime() - new Date(lastRunAt).getTime() >= 60 * 1000
}
