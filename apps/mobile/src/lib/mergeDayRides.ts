export type DayRideItem = { id: string; dayId?: string; kind: string }

type RidePage<T extends DayRideItem> = {
  docs: T[]
  hasNextPage?: boolean
  nextPage?: number | null
}

/** Add trip logbook rides to a day timeline without duplicating rides already returned by /day. */
export function mergeDayRides<T extends DayRideItem>(
  dayId: string,
  timeline: T[],
  rides: T[],
  authoritative = false,
): T[] {
  const allowedRideIds = new Set(rides.filter((item) => item.dayId === dayId).map((item) => item.id))
  const merged = authoritative
    ? timeline.filter((item) => item.kind !== 'ride' || (item.dayId === dayId && allowedRideIds.has(item.id)))
    : [...timeline]
  const ids = new Set(merged.map((item) => item.id))
  for (const item of rides) {
    if (item.kind !== 'ride' || item.dayId !== dayId || ids.has(item.id)) continue
    ids.add(item.id)
    merged.push(item)
  }
  return merged
}

export async function fetchAllLogbookRides<T extends DayRideItem>(
  fetchPage: (page: number) => Promise<RidePage<T>>,
): Promise<T[]> {
  const rides: T[] = []
  let page = 1
  while (true) {
    const result = await fetchPage(page)
    rides.push(...result.docs.filter((item) => item.kind === 'ride'))
    if (!result.hasNextPage) return rides
    page = result.nextPage ?? page + 1
  }
}
