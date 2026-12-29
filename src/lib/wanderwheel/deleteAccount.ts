import type { Payload, PayloadRequest, Where } from 'payload'
import { randomUUID } from 'node:crypto'

const relationId = (value: unknown): string | null => {
  if (typeof value === 'string') return value
  if (value && typeof value === 'object' && 'id' in value) {
    const id = (value as { id?: unknown }).id
    if (typeof id === 'string') return id
  }
  return null
}

const SELF_DELETE_ROLES = new Set(['Customer', 'Wanderwheel Follower'])

export function canSelfDeleteWanderwheelAccount(user: { roleNames?: string[] | null }): boolean {
  const names = user.roleNames ?? []
  if (!names.includes('Customer')) return false
  return names.every((name) => SELF_DELETE_ROLES.has(name))
}

async function hasJournalDependencies(
  payload: Payload,
  userId: string,
  email: string,
  req: PayloadRequest,
) {
  const owned = { creator: { equals: userId } }
  for (const collection of ['trips', 'trip-shares', 'stops', 'rides'] as const) {
    const or: Where[] = [owned]
    if (collection === 'trips') {
      or.push(
        { 'members.user': { equals: userId } },
        {
          'inviteState.pending.email': { equals: email.trim().toLowerCase() },
        },
      )
    }
    if (collection === 'trip-shares') or.push({ recipients: { in: [userId] } })
    const { totalDocs } = await payload.count({
      collection,
      where: { or },
      req,
      overrideAccess: true,
    })
    if (totalDocs !== 0) return true
  }
  return false
}

async function assertBulkDelete(
  payload: Payload,
  collection: 'stops' | 'rides' | 'trip-shares' | 'trips',
  where: Where,
  req: PayloadRequest,
) {
  const result = await payload.delete({
    collection,
    where,
    req,
    depth: 0,
    overrideAccess: true,
  })
  if (result.errors.length) throw new Error('Incomplete account cleanup')
}

// Without a transaction, keep the user and parent trips until their dependents
// are gone. Each step can run again after an interruption. Atomic pulls preserve
// concurrent additions by other members of a shared journal.
export async function deleteStandaloneAccount(
  payload: Payload,
  userId: string,
  email: string,
  req: PayloadRequest,
) {
  const address = email.trim().toLowerCase()
  if (await hasJournalDependencies(payload, userId, address, req)) {
    const db = payload.db.collections
    const other = { creator: { $ne: userId } }
    await db.trips.updateMany(
      { ...other, 'members.user': userId },
      { $pull: { members: { user: userId } }, $inc: { revision: 1 } },
    )
    await db.trips.updateMany(
      { ...other, 'inviteState.pending.email': address },
      {
        $pull: { 'inviteState.pending': { email: address } },
        $set: { 'inviteState.version': randomUUID() },
        $inc: { revision: 1 },
      },
    )
    const shares = db['trip-shares']
    await shares.deleteMany({ ...other, recipients: { $all: [userId], $size: 1 } })
    await shares.updateMany(
      { ...other, recipients: userId, 'recipients.1': { $exists: true } },
      { $pull: { recipients: userId }, $inc: { revision: 1 } },
    )

    const owned = { creator: { equals: userId } }
    const trips = await payload.find({
      collection: 'trips',
      where: owned,
      select: { creator: true },
      depth: 0,
      pagination: false,
      req,
      overrideAccess: true,
    })
    const ids = trips.docs.map(({ id }) => id)
    const children = ids.length ? { or: [owned, { trip: { in: ids } }] } : owned
    for (const collection of ['trip-shares', 'rides', 'stops'] as const) {
      await assertBulkDelete(payload, collection, children, req)
    }
    if (ids.length)
      await assertBulkDelete(payload, 'trips', { and: [owned, { id: { in: ids } }] }, req)
    if (await hasJournalDependencies(payload, userId, address, req)) {
      throw new Error('Account cleanup incomplete')
    }
  }
  await payload.delete({ collection: 'users', id: userId, req, overrideAccess: true })
}

export async function deleteWanderwheelAccountData(
  payload: Payload,
  userId: string,
  req: PayloadRequest,
) {
  const context = { deletingWanderwheelAccount: true }
  const email = req.user?.collection === 'users' ? req.user.email.trim().toLowerCase() : undefined

  const memberTrips = await payload.find({
    collection: 'trips',
    where: {
      and: [
        { creator: { not_equals: userId } },
        {
          or: [
            { 'members.user': { equals: userId } },
            ...(email ? [{ 'inviteState.pending.email': { equals: email } }] : []),
          ],
        },
      ],
    },
    pagination: false,
    depth: 0,
    showHiddenFields: true,
    overrideAccess: true,
    req,
  })
  for (const trip of memberTrips.docs) {
    const members = (trip.members ?? []).filter((row) => relationId(row.user) !== userId)
    const state = trip.inviteState as
      | {
          version?: string
          pending?: Array<{ email?: string | null; [key: string]: unknown }>
        }
      | null
      | undefined
    const pending = Array.isArray(state?.pending)
      ? state.pending.filter((invite) => !email || invite.email?.trim().toLowerCase() !== email)
      : undefined
    const inviteState =
      pending && pending.length !== state?.pending?.length
        ? { ...state, version: randomUUID(), pending }
        : undefined
    await payload.update({
      collection: 'trips',
      id: trip.id,
      data: { members, ...(inviteState ? { inviteState } : {}) },
      overrideAccess: true,
      req,
      context,
    })
  }

  const recipientShares = await payload.find({
    collection: 'trip-shares',
    where: {
      and: [{ creator: { not_equals: userId } }, { recipients: { in: [userId] } }],
    },
    pagination: false,
    depth: 0,
    overrideAccess: true,
    req,
  })
  for (const share of recipientShares.docs) {
    const recipients = (share.recipients ?? [])
      .map(relationId)
      .filter((id): id is string => Boolean(id && id !== userId))
    if (recipients.length === 0) {
      await payload.delete({
        collection: 'trip-shares',
        id: share.id,
        req,
        overrideAccess: true,
      })
    } else {
      await payload.update({
        collection: 'trip-shares',
        id: share.id,
        data: { recipients, revision: share.revision + 1 },
        overrideAccess: true,
        req,
      })
    }
  }

  for (const collection of ['trip-shares', 'rides', 'stops'] as const) {
    await assertBulkDelete(payload, collection, { creator: { equals: userId } }, req)
  }

  await assertBulkDelete(payload, 'trips', { creator: { equals: userId } }, req)

  await payload.delete({ collection: 'users', id: userId, req, overrideAccess: true })
}
