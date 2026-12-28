import type { BasePayload, TaskConfig } from 'payload'
import type { MongooseAdapter } from '@payloadcms/db-mongodb'
import { applyScheduledProgress } from '@/lib/wanderwheel/progress'
import { details } from '@/lib/wanderwheel/schema'

export async function advanceScheduledProgress(payload: BasePayload, now = new Date()) {
  const db = (payload.db as MongooseAdapter).collections
  let scanned = 0
  let updated = 0
  // Stream only opted-in journals. The private progress state is excluded
  // from Payload reads and is needed here for correction and retry handling.
  const cursor = db.trips
    .find(
      {
        'body.progressSettings.mode': { $in: ['schedule', 'gps'] },
        'body.progressSettings.paused': false,
        'body.status': { $in: ['active', 'planned'] },
      },
      { body: 1, revision: 1, progressState: 1 },
    )
    .lean()
    .cursor()
  for await (const trip of cursor) {
    scanned++
    const parsed = details.safeParse(trip.body)
    if (!parsed.success) continue
    const state = (trip.progressState ?? {}) as Record<string, unknown>
    const next = applyScheduledProgress(parsed.data, now, Number(state.estimatedDistanceM ?? 0))
    if (!next) continue
    const saved = await db.trips.updateOne(
      { _id: trip._id, revision: trip.revision },
      {
        $set: {
          body: next.body,
          progressState: { ...state, estimatedDistanceM: next.estimatedDistanceM },
        },
        $inc: { revision: 1 },
      },
    )
    if (saved.matchedCount) updated++
  }
  return { scanned, updated }
}

export const advanceWanderwheelProgressTask: TaskConfig = {
  slug: 'advanceWanderwheelProgress',
  label: 'Advance Scheduled Wanderwheel Progress',
  schedule: [{ cron: '*/15 * * * *', queue: 'wanderwheel-progress' }],
  handler: async ({ req }) => ({ output: await advanceScheduledProgress(req.payload) }),
}
