import { createElement } from 'react'
import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import Journal from '@/components/Journal'
import type { DemoSnapshot } from '@/lib/wanderwheel/demoTrip'
import demo from '@/lib/wanderwheel/demoSnapshot.json'

const state = vi.hoisted(() => ({ deleted: false, role: 'owner', includeRide: false }))
const savedRide = vi.hoisted(() => ({
  id: 'd'.repeat(24),
  revision: 3,
  dayId: 'day-1',
  kind: 'ride',
  name: 'Riverfront ride',
  startedAt: '2026-06-11T19:00:00Z',
  distanceM: 4023,
  durationS: 1200,
  status: 'logged',
}))
const deleteStop = vi.hoisted(() =>
  vi.fn(async () => {
    state.deleted = true
  }),
)
vi.mock('@/lib/wanderwheel/client', async (original) => ({
  ...(await original<object>()),
  wanderwheel: () => {
    const trip = {
      id: 'b'.repeat(24),
      title: 'Summer',
      revision: 1,
      get myRole() {
        return state.role
      },
      origin: 'Chicago',
      originPoint: [-87, 41],
      status: 'active',
      members: [],
      currentDayId: 'day-1',
      plannedDistanceM: 100,
      traveledDistanceM: 0,
      days: [1, 2].map((n) => ({
        id: 'day-' + n,
        city: 'Chicago',
        region: 'IL',
        date: '2026-06-1' + n,
        timeZone: 'America/Chicago',
        center: [-87, 41],
      })),
    }
    return {
      trips: async () => ({ docs: [trip], hasNextPage: false }),
      nearby: async () => ({ docs: [], hasNextPage: false }),
      trip: () => ({
        read: async () => trip,
        day: async (id: string) => ({
          nearby: [],
          timeline:
            id === 'day-1' && !state.deleted
              ? [
                  ...(state.includeRide ? [savedRide] : []),
                  {
                    id: 'c'.repeat(24),
                    revision: 2,
                    dayId: id,
                    kind: 'stop',
                    name: 'Lake picnic',
                    scheduledAt: '2026-06-11T18:00:00Z',
                    status: 'planned',
                  },
                ]
              : [],
        }),
        logbook: async () => ({
          docs: state.includeRide ? [savedRide] : [],
          hasNextPage: false,
          rideCount: 0,
          totalRideDistanceM: 0,
        }),
        route: async () => ({ route: null }),
        planVersions: async () => ({ revision: 1, versions: [] }),
        deleteStop,
      }),
    }
  },
}))
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  state.deleted = false
  state.role = 'owner'
  state.includeRide = false
  deleteStop.mockClear()
})
async function start(initialDemo?: DemoSnapshot) {
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) =>
    Response.json(String(input).includes('/api/users/me') ? { user: { id: 'owner' } } : {}),
  )
  render(createElement(Journal, { initialDemo }))
  await screen.findByRole('button', { name: /Lake picnic/ })
}
it('loads saved stops on Home when the demo and signed-in trip share an ID', async () => {
  const snapshot = structuredClone(demo) as unknown as DemoSnapshot
  snapshot.trip.id = 'b'.repeat(24)
  snapshot.timeline = []
  await start(snapshot)
  expect(screen.getByRole('button', { name: 'Delete day' })).toBeTruthy()
})
it('confirms saved-entry deletion and refreshes the itinerary', async () => {
  await start()
  fireEvent.click(screen.getByRole('button', { name: /Lake picnic/ }))
  fireEvent.click(await screen.findByRole('button', { name: 'Delete stop' }))
  const dialog = screen.getByRole('dialog')
  expect(within(dialog).getByText(/Permanently delete/).textContent).toContain('Lake picnic')
  expect(deleteStop).not.toHaveBeenCalled()
  fireEvent.click(within(dialog).getByRole('button', { name: 'Delete permanently' }))
  await waitFor(() => expect(deleteStop).toHaveBeenCalledWith('c'.repeat(24), 2))
  await waitFor(() => expect(screen.queryByRole('button', { name: /Lake picnic/ })).toBeNull())
})
it('shows a saved ride once when both the day and logbook responses include it', async () => {
  state.includeRide = true
  await start()
  fireEvent.click(screen.getAllByRole('button', { name: 'Logbook' })[0])
  expect(await screen.findAllByRole('button', { name: /Riverfront ride/ })).toHaveLength(1)
  fireEvent.click(screen.getByRole('button', { name: /Riverfront ride/ }))
  expect(await screen.findByRole('dialog')).toBeTruthy()
  expect(screen.getByRole('dialog').textContent).toContain('Riverfront ride')
})
it('allows canceling trip deletion before any write', async () => {
  await start()
  fireEvent.click(screen.getByRole('button', { name: 'My trips' }))
  fireEvent.click(await screen.findByRole('button', { name: 'Delete trip' }))
  expect(screen.getByText(/all its days, stops, rides/)).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  expect(state.deleted).toBe(false)
})
it('hides delete controls for viewers', async () => {
  state.role = 'viewer'
  await start()
  expect(screen.queryByRole('button', { name: 'Delete day' })).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: /Lake picnic/ }))
  expect(screen.queryByRole('button', { name: 'Delete stop' })).toBeNull()
})
it('lets editors manage days and progress while protecting ownership', async () => {
  state.role = 'editor'
  await start()
  expect(screen.getByRole('button', { name: 'Delete day' })).toBeTruthy()
  expect(screen.queryByRole('button', { name: 'Trip access' })).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'My trips' }))
  expect(await screen.findByRole('button', { name: 'Update trip progress' })).toBeTruthy()
  expect(screen.queryByRole('button', { name: 'Delete trip' })).toBeNull()
})
