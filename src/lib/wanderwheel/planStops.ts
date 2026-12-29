import type { Stop, Trip } from '@/payload-types'
import type { PlanState } from './planChat'

// Standalone MongoDB can only atomically save one document. Keep new stops on
// the trip, and hide removed records only while their source revision matches.
export function planStops(trip: Trip, chat: PlanState, records: Stop[]) {
  const hidden = new Map(chat.hiddenStops?.map((s) => [s.id, s.baseRevision]))
  const visible = records.filter((s) => hidden.get(s.id) !== s.revision)
  for (const stop of chat.stops) {
    if (stop.baseRevision !== 0) continue
    visible.push({
      id: stop.id,
      creator: trip.creator,
      trip: trip.id,
      revision: 0,
      body: stop.body,
      dayId: stop.body.dayId,
      at: stop.body.scheduledAt ?? stop.body.visitedAt!,
      requestKey: 'plan-' + stop.id,
      digest: stop.id,
      createdAt: trip.createdAt,
      updatedAt: trip.updatedAt,
    })
  }
  return visible
}
