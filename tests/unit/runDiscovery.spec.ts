import type { PayloadRequest } from 'payload'
import { expect, it, vi } from 'vitest'
import { runDiscovery } from '@/endpoints/runDiscovery'

function setup(role = 'Admin') {
  const find = vi.fn()
  const queue = vi.fn()
  const run = vi.fn().mockResolvedValue({ noJobsRemaining: true })
  const req = {
    user: { roleNames: [role] },
    query: { start: '1' },
    payload: { find, jobs: { queue, run } },
  } as unknown as PayloadRequest
  return { req, find, queue, run }
}

it('rejects non-admins before accessing trips or jobs', async () => {
  const { req, find, run } = setup('Customer')
  expect((await runDiscovery.handler(req)).status).toBe(403)
  expect(find).not.toHaveBeenCalled()
  expect(run).not.toHaveBeenCalled()
})

it('queues missing upcoming trips once and runs only discovery tasks', async () => {
  const { req, find, queue, run } = setup()
  const day = {
    id: 'a',
    city: 'Chicago',
    region: 'IL',
    timeZone: 'America/Chicago',
    center: [-87, 41],
    date: '2099-01-01',
  }
  const body = {
    title: 'Trip',
    origin: 'Home',
    originPoint: [-80, 40],
    currentDayId: 'a',
    days: [day],
    status: 'active',
    plannedDistanceM: 0,
    traveledDistanceM: 0,
  }
  find
    .mockResolvedValueOnce({ docs: [{ input: { tripId: 'pending', dayId: 'a' } }] })
    .mockResolvedValueOnce({
      docs: [
        { id: 'pending', body },
        { id: 'old', body: { ...body, days: [{ ...day, date: '2000-01-01' }] } },
        { id: 'archived', body: { ...body, status: 'archived' } },
      ],
      hasNextPage: true,
    })
    .mockResolvedValueOnce({ docs: [{ id: 'new', body }] })
  run.mockResolvedValueOnce({ jobStatus: { abc: { status: 'success' } } })
  expect(await (await runDiscovery.handler(req)).json()).toEqual({
    status: 'success',
    tripIds: ['pending', 'new'],
  })
  expect(queue).toHaveBeenCalledExactlyOnceWith({
    task: 'enrichWanderwheelTrip',
    input: { tripId: 'new', dayId: 'a', publishPlan: true },
    req,
    overrideAccess: false,
  })
  expect(run).toHaveBeenCalledWith({
    req,
    overrideAccess: false,
    allQueues: true,
    limit: 1,
    where: {
      taskSlug: {
        in: [
          'enrichWanderwheelTrip',
          'ingestWanderwheelEvents',
          'ingestWanderwheelTrails',
          'ingestWanderwheelUtilities',
          'ingestWanderwheelLodging',
        ],
      },
    },
  })
  req.query = {}
  expect(await (await runDiscovery.handler(req)).json()).toEqual({ status: 'done' })
  expect(find).toHaveBeenCalledTimes(3)
})
