type CalendarDay = { date: string; city: string; id: string }

type CalendarItem = { dayId?: string; name: string; kind: string }

export function TripCalendar({ days, index, items = [], visit }: { days: readonly CalendarDay[]; index: number; items?: readonly CalendarItem[]; visit: (index: number) => void }) {
  const selected = days[index]
  const month = selected.date.slice(0, 7)
  const first = new Date(month + '-01T00:00:00Z')
  const offset = first.getUTCDay()
  const count = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate()
  const byDate = new Map(days.map((day) => [day.date, day]))
  const title = first.toLocaleDateString('en-US', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  })

  return (
    <section className="trip-calendar" aria-label="Trip calendar">
      <div className="calendar-heading">
        <div>
          <small>Trip calendar</small>
          <h2>{title}</h2>
        </div>
        <p>
          Day {index + 1} of {days.length} · <strong>{selected.city}</strong>
        </p>
      </div>
      <table aria-label={title}>
        <thead>
          <tr>
            {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((label) => (
              <th key={label} scope="col">
                {label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {Array.from({ length: Math.ceil((offset + count) / 7) }, (_, week) => (
            <tr key={week}>
              {Array.from({ length: 7 }, (_, column) => {
                const number = week * 7 + column - offset + 1
                if (number < 1 || number > count) return <td key={column} />
                const iso = month + '-' + String(number).padStart(2, '0')
                const day = byDate.get(iso)
                return (
                  <td key={column} className={day ? 'trip-date' : undefined}>
                    <time dateTime={iso} aria-current={iso === selected.date ? 'true' : undefined}>
                      {number}
                    </time>
                    {day && (
                      <button type="button" className="trip-calendar-day" aria-label={`Show ${day.city} on ${iso}`} onClick={() => visit(days.indexOf(day))}>
                        <span title={day.city}>{day.city}</span>
                        {items.filter((item) => item.dayId === day.id).map((item) => (
                          <small key={item.name} title={item.name}>{item.name}</small>
                        ))}
                      </button>
                    )}
                  </td>
                )
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  )
}
