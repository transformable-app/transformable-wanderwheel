import fs from 'node:fs'
import path from 'node:path'
import dotenv from 'dotenv'

dotenv.config({ quiet: true })

const mongoDir = fs
  .readdirSync(path.resolve('node_modules/.pnpm'))
  .find((d) => d.startsWith('mongodb@'))

if (!mongoDir) {
  throw new Error('Could not find mongodb package in node_modules/.pnpm')
}

const { MongoClient } = await import(
  path.resolve('node_modules/.pnpm', mongoDir, 'node_modules/mongodb/lib/index.js')
)

const dbUrl = process.env.DATABASE_URL
if (!dbUrl) {
  throw new Error('DATABASE_URL is not set in .env')
}

const client = new MongoClient(dbUrl)
await client.connect()

try {
  const db = client.db()
  const trips = await db
    .collection('trips')
    .find({})
    .sort({ updatedAt: -1 })
    .limit(10)
    .toArray()

  if (!trips.length) {
    throw new Error('No trips found in database.')
  }

  const tripDoc =
    trips.find((t) => t.body?.status === 'active') ??
    trips.find((t) => t.body?.status === 'planned') ??
    trips[0]

  const tripId = tripDoc._id
  const data = tripDoc.body

  const [stops, rides, discoveries] = await Promise.all([
    db.collection('stops').find({ trip: tripId }).toArray(),
    db.collection('rides').find({ trip: tripId }).toArray(),
    db.collection('discoveries').find({ _status: 'published' }).limit(500).toArray(),
  ])

  const loggedStopIds = new Set(
    rides.map((r) => r.body?.stopId).filter(Boolean).map(String),
  )

  const timeline = [
    ...stops.map((s) => ({
      ...s.body,
      id: String(s._id),
      revision: s.revision ?? 1,
      status: s.body?.visitedAt || loggedStopIds.has(String(s._id)) ? 'logged' : 'planned',
    })),
    ...rides.map((r) => ({
      ...r.body,
      id: String(r._id),
      revision: r.revision ?? 1,
      kind: 'ride',
      status: 'logged',
    })),
  ]

  const serializedDiscoveries = discoveries
    .filter((d) => Array.isArray(d.point) && d.point.length === 2)
    .map((d) => ({
      id: String(d._id),
      name: d.title,
      kind: d.kind,
      point: [d.point[0], d.point[1]],
      ...(d.difficulty ? { difficulty: d.difficulty } : {}),
      ...(d.distanceM != null ? { distanceM: d.distanceM } : {}),
      ...(d.gainM != null ? { gainM: d.gainM } : {}),
      ...(d.startsAt ? { startsAt: d.startsAt } : {}),
      ...(d.endsAt ? { endsAt: d.endsAt } : {}),
      ...(d.timeZone ? { timeZone: d.timeZone } : {}),
      ...(d.summary ? { summary: d.summary } : {}),
    }))

  const days = data.days ?? []
  const snapshot = {
    trip: {
      id: String(tripDoc._id),
      slug: tripDoc.slug ?? null,
      ...data,
      planningDays: days.map((d) => (d.sceneKey ? { ...d, label: d.sceneKey } : d)),
      startDate: days[0]?.date ?? '',
      endDate: days[days.length - 1]?.date ?? '',
      destination: days.length
        ? `${days[days.length - 1].city}, ${days[days.length - 1].region}`
        : '',
      dayCount: days.length,
      revision: tripDoc.revision ?? 1,
      myRole: 'owner',
      members: [],
    },
    timeline,
    discoveries: serializedDiscoveries,
  }

  const outPath = path.resolve('src/lib/wanderwheel/demoSnapshot.json')
  fs.writeFileSync(outPath, JSON.stringify(snapshot, null, 2) + '\n', 'utf8')
  console.log(
    `Exported demo snapshot to ${outPath}: trip="${snapshot.trip.title}" (${days.length} days, ${timeline.length} timeline items, ${serializedDiscoveries.length} discoveries)`,
  )
} finally {
  await client.close()
}
