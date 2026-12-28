import { expect, it, vi } from 'vitest'
import { fetchAllLogbookRides, mergeDayRides } from '../../apps/mobile/src/lib/mergeDayRides'
import type { DayRideItem } from '../../apps/mobile/src/lib/mergeDayRides'

const ride = (id: string, dayId: string): DayRideItem & { name: string; distanceM: number; durationS: number; status: string } => ({
  id,
  dayId,
  name: id,
  kind: 'ride',
  distanceM: 2414,
  durationS: 900,
  status: 'logged',
})

it('fetches every logbook page and merges only matching day rides once', async () => {
  const fetchPage = vi.fn(async (page: number) =>
    page === 1
      ? { docs: [ride('ride-1', 'day-a')], hasNextPage: true, nextPage: 2 }
      : { docs: [ride('ride-2', 'day-b')], hasNextPage: false, nextPage: null },
  )
  const rides = await fetchAllLogbookRides(fetchPage)
  expect(fetchPage).toHaveBeenCalledTimes(2)
  expect(rides.map((item) => item.id)).toEqual(['ride-1', 'ride-2'])

  const timeline = mergeDayRides(
    'day-a',
    [ride('ride-1', 'day-a')],
    rides,
    true,
  )
  expect(timeline.map((item) => item.id)).toEqual(['ride-1'])
  expect(mergeDayRides('day-b', [], rides).map((item) => item.id)).toEqual(['ride-2'])
  expect(mergeDayRides('day-c', [], rides)).toEqual([])
})

it('keeps cached rides available when the logbook request fails', () => {
  expect(mergeDayRides('day-a', [], [ride('cached-ride', 'day-a')])).toEqual([
    ride('cached-ride', 'day-a'),
  ])
})

it('removes rides absent from an authoritative logbook response', () => {
  expect(
    mergeDayRides('day-a', [ride('deleted-ride', 'day-a')], [], true),
  ).toEqual([])
})
