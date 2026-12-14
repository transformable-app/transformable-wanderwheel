import type { Payload } from 'payload'
import { handleEndpoints } from 'payload'
import fixture from '../docs/wanderwheel-day.example.json'
import { userHasCustomerRole } from '../src/access/contentManagerRestrictions'

import {cities} from '../src/components/Journal/cities'
const clientId = (n: number) => '216af889-75a7-4106-9414-' + String(n).padStart(12, '0')

export async function seedJournal(payload: Payload, token: string) {
  if (
    !/^mongodb:\/\/127\.0\.0\.1:\d+\/ww_(test|demo)_\w+$/.test(process.env.DATABASE_URL ?? '') ||
    process.env.NODE_ENV === 'production'
  )
    throw Error('Use a dedicated localhost ww_demo_ database')
  async function post(path: string, body: unknown) {
    const response = await handleEndpoints({
      config: payload.config,
      request: new Request('http://localhost:3000/api/mobile/v1/trips' + path, {
        method: 'POST',
        headers: { authorization: 'JWT ' + token, 'content-type': 'application/json' },
        body: JSON.stringify(body),
      }),
    })
    if (!response.ok) throw Error('Demo creation failed ' + response.status)
    return (await response.json()) as { id: string }
  }
  const { title, origin, currentDayId, plannedDistanceM, traveledDistanceM } = fixture.trip
  const days = cities.map(([city, region, tz, x, y], i) => ({
    city,
    region,
    center: [x, y],
    id: i === 1 ? currentDayId : 'day-' + (i + 1),
    date: '2026-06-' + (15 + i),
    timeZone: 'America/' + tz,
    sceneKey: city.toLowerCase().replaceAll(' ', '-'),
  }))
  const trip = await post('', {
    clientId: clientId(0),
    title,
    origin,
    currentDayId,
    plannedDistanceM,
    traveledDistanceM,
    days,
    originPoint: [-75.17, 39.95],
    status: 'active',
  })
  for (const [index, item] of fixture.timeline.entries()) {
    const { kind, name, scheduledAt, visitedAt, point, note } = item
    let discoveryId: string | undefined
    if (item.discoveryId) {
      const externalId = 'workshop-' + item.discoveryId
      const existing = (
        await payload.find({
          collection: 'discoveries',
          where: { externalId: { equals: externalId } },
          limit: 1,
        })
      ).docs[0]
      discoveryId = (
        existing ??
        (await payload.create({
          collection: 'discoveries',
          data: {
            title: name,
            externalId,
            kind: kind as 'trail' | 'stop' | 'event',
            timeZone: fixture.day.timeZone,
            point: [point[0], point[1]],
            rank: kind === 'stop' ? 0 : 10,
            _status: 'published',
            ...(kind === 'event' ? { startsAt: scheduledAt, endsAt: '2026-06-17T02:00:00Z' } : {}),
            ...(kind === 'trail' ? { difficulty: 'easy', distanceM: 4023, gainM: 11 } : {}),
          },
        }))
      ).id
    }
    await post('/' + trip.id + '/stops', {
      clientId: clientId(index + 1),
      dayId: currentDayId,
      name,
      kind,
      point,
      note,
      scheduledAt,
      visitedAt: visitedAt ?? undefined,
      discoveryId,
    })
  }
  await post('/' + trip.id + '/rides', {
    clientId: clientId(5),
    dayId: days[0].id,
    name: 'Cleveland Lakefront',
    startedAt: '2026-06-15T16:00:00Z',
    distanceM: 14806,
    durationS: 3180,
    source: 'manual',
  })
  return trip.id
}

export async function run() {
  const { getPayload } = await import('payload')
  const { default: config } = await import('@payload-config')
  const payload = await getPayload({ config })
  try {
    const { user, token } = await payload.login({
      collection: 'users',
      data: { email: process.env.DEMO_EMAIL ?? '', password: process.env.DEMO_PASSWORD ?? '' },
    })
    if (!token || !userHasCustomerRole(user)) throw Error('Use a Customer account')
    console.log('Demo trip', await seedJournal(payload, token))
  } finally {
    await payload.destroy()
  }
}
