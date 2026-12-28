import { tripSlug } from '@/lib/wanderwheel/tripSlug'
import { createHash, randomUUID } from 'node:crypto'
import { APIError } from 'payload'
import type {
  CollectionAfterDeleteHook,
  CollectionBeforeChangeHook,
  CollectionBeforeValidateHook,
  CollectionConfig,
  Field,
  PayloadRequest,
} from 'payload'
import { adminOnly } from '@/access/adminOnly'
import { isCurrentOrFutureDate, line, zone } from '@/lib/wanderwheel/schema'
import { z } from 'zod'

// Internal idempotency fields are assigned by the mobile API. Hidden so admins are not
// blocked by required values they cannot produce; trips generates them when missing.
const key: Field[] = [
  { name: 'requestKey', type: 'text', unique: true, required: true, admin: { hidden: true } },
  { name: 'digest', type: 'text', required: true, admin: { hidden: true } },
]

const assignTripKeys: CollectionBeforeValidateHook = ({ data, operation, originalDoc }) => {
  if (operation === 'create' && data && !data.requestKey) {
    data.requestKey = 'admin-' + randomUUID()
    data.digest ??= createHash('sha256').update(data.requestKey).digest('hex')
  }
  if (data) {
    data.slug =
      operation === 'create' ? tripSlug(data.body?.title, data.requestKey) : originalDoc?.slug
  }
  return data
}

const validateTripDates: CollectionBeforeValidateHook = ({ data, operation, originalDoc, req }) => {
  if (req.context.wanderwheel === true) return data
  const days = (data?.body as { days?: Array<{ id?: string; date?: string; timeZone?: string }> })
    ?.days
  if (!Array.isArray(days)) return data
  const prevDays = Array.isArray(originalDoc?.body?.days)
    ? (originalDoc.body.days as Array<{ id?: string; date?: string }>)
    : []
  for (const day of days) {
    if (!day?.date || !day?.timeZone) continue
    const prev = operation === 'update' ? prevDays.find((d) => d.id === day.id) : undefined
    if (prev?.date !== day.date && !isCurrentOrFutureDate(day.date, day.timeZone)) {
      throw new APIError('Trip days must be today or in the future', 400)
    }
  }
  return data
}

// Mobile clients write through compare-and-set on `revision`; bump it for admin edits so a
// stale client gets REVISION_CONFLICT instead of silently overwriting the change.
const bumpTripRevision: CollectionBeforeChangeHook = ({ data, operation, originalDoc, req }) => {
  if (operation === 'update' && req.context.wanderwheel !== true)
    data.revision = (originalDoc?.revision ?? 0) + 1
  return data
}

export async function deleteTripChildren(tripId: string, req: PayloadRequest) {
  for (const collection of ['rides', 'stops', 'trip-shares'] as const) {
    const children = await req.payload.find({
      collection,
      depth: 0,
      pagination: false,
      overrideAccess: true,
      req,
      where: { trip: { equals: tripId } },
    })
    for (const child of children.docs) {
      await req.payload.delete({ collection, id: child.id, overrideAccess: true, req })
    }
  }
}
const cascadeTripChildren: CollectionAfterDeleteHook = async ({ doc, req }) => {
  await deleteTripChildren(doc.id, req)
  return doc
}

// A deleted trail stop must not erase the ride from the logbook.
export async function unlinkStopRides(stopId: string, req: PayloadRequest) {
  const rides = await req.payload.find({
    collection: 'rides',
    where: { stop: { equals: stopId } },
    depth: 0,
    pagination: false,
    overrideAccess: true,
    req,
  })
  for (const ride of rides.docs) {
    const body = { ...(ride.body as Record<string, unknown>) }
    delete body.stopId
    await req.payload.update({
      collection: 'rides',
      id: ride.id,
      data: { body, stop: null, revision: ride.revision + 1 },
      overrideAccess: true,
      req,
    })
  }
}
const unlinkRides: CollectionAfterDeleteHook = async ({ doc, req }) => {
  await unlinkStopRides(doc.id, req)
  return doc
}

// Journals are written by the mobile API through compare-and-set updates. `adminManaged`
// collections (trips) additionally let Admins create, edit and delete from the admin panel.
const privateCollection = (
  slug: string,
  fields: Field[],
  adminManaged = false,
): CollectionConfig => ({
  slug,
  admin: {
    group: 'Wanderwheel',
    components: adminManaged
      ? undefined
      : {
          beforeListTable: ['@/components/Admin/DeleteJournalEntries#DeleteSelected'],
          edit: {
            beforeDocumentControls: ['@/components/Admin/DeleteJournalEntries#DeleteDocument'],
          },
        },
    defaultColumns:
      slug === 'trips'
        ? ['id', 'creator', 'updatedAt']
        : slug === 'trip-shares'
          ? ['trip', 'creator', 'expiresAt', 'revokedAt']
          : ['trip', 'creator', 'dayId', 'at'],
  },
  graphQL: false,
  access: {
    admin: adminOnly,
    read: ({ req }) => req.context.wanderwheel === true || adminOnly({ req }),
    create: ({ req }) => req.context.wanderwheel === true || (adminManaged && adminOnly({ req })),
    update: adminManaged ? adminOnly : () => false,
    delete: adminManaged ? adminOnly : () => false,
  },
  hooks: adminManaged
    ? {
        beforeValidate: [assignTripKeys, validateTripDates],
        beforeChange: [bumpTripRevision],
        afterDelete: [cascadeTripChildren],
      }
    : slug === 'stops'
      ? { afterDelete: [unlinkRides] }
      : undefined,
  fields: [
    { name: 'creator', type: 'relationship', relationTo: 'users', required: true, index: true },
    { name: 'revision', type: 'number', required: true, defaultValue: 1 },
    {
      name: 'body',
      type: 'json',
      required: true,
      access: { read: ({ req }) => slug !== 'trip-shares' || req.context.wanderwheel === true },
    },
    ...fields,
  ],
})
const parent: Field = {
  name: 'trip',
  type: 'relationship',
  relationTo: 'trips',
  required: true,
  index: true,
}
const entry: Field[] = [
  parent,
  ...key,
  { name: 'dayId', type: 'text', required: true, index: true },
  { name: 'at', type: 'date', required: true, index: true },
]
export const wanderwheelCollections: CollectionConfig[] = [
  privateCollection(
    'trips',
    [
      ...key,
      { name: 'createdOnPaidPlan', type: 'checkbox', admin: { hidden: true } },
      {
        name: 'progressState',
        type: 'json',
        admin: { hidden: true },
        access: { read: () => false, create: () => false, update: () => false },
      },
      {
        name: 'inviteState',
        type: 'json',
        hidden: true,
        access: { read: () => false, create: () => false, update: () => false },
      },
      {
        name: 'planChat',
        type: 'json',
        admin: { hidden: true },
        access: { create: () => false, update: () => false },
      },
      { name: 'slug', type: 'text', admin: { readOnly: true } },
      {
        name: 'members',
        type: 'array',
        fields: [
          { name: 'user', type: 'relationship', relationTo: 'users', required: true, index: true },
          { name: 'role', type: 'select', options: ['editor', 'viewer'], required: true },
        ],
      },
    ],
    true,
  ),
  privateCollection('stops', entry),
  privateCollection('rides', [
    ...entry,
    { name: 'stop', type: 'relationship', relationTo: 'stops', index: true },
  ]),
  privateCollection('trip-shares', [
    parent,
    {
      name: 'recipients',
      type: 'relationship',
      relationTo: 'users',
      hasMany: true,
      index: true,
      required: true,
    },
    { name: 'expiresAt', type: 'date', required: true },
    { name: 'revokedAt', type: 'date' },
    { name: 'observedAt', type: 'date' },
  ]),
  {
    slug: 'discoveries',
    admin: {
      group: 'Wanderwheel',
      useAsTitle: 'title',
      defaultColumns: ['title', 'kind', 'startsAt', '_status'],
    },
    access: {
      create: adminOnly,
      update: adminOnly,
      delete: adminOnly,
      read: ({ req }) => adminOnly({ req }) || { _status: { equals: 'published' } },
    },
    versions: { drafts: true },
    fields: [
      { name: 'title', type: 'text', required: true, maxLength: 100 },
      {
        name: 'kind',
        type: 'select',
        options: ['stop', 'trail', 'camp', 'event', 'utility'],
        required: true,
      },
      { name: 'summary', type: 'textarea' },
      { name: 'point', type: 'point', index: true, required: true },
      {
        name: 'timeZone',
        type: 'text',
        required: true,
        validate: (v: unknown) => zone.safeParse(v).success || 'Invalid time zone',
      },
      { name: 'image', type: 'upload', relationTo: 'media' },
      { name: 'sourceUrl', type: 'text' },
      { name: 'attribution', type: 'text' },
      {
        name: 'expiresAt',
        type: 'date',
        admin: { readOnly: true },
        access: { create: () => false, update: () => false },
      },
      { name: 'externalId', type: 'text', index: true },
      { name: 'rank', type: 'number', defaultValue: 0 },
      ...(['startsAt', 'endsAt'] as const).map((name): Field => ({
        name,
        type: 'date',
        index: true,
        admin: {
          condition: (data) => data.kind === 'event',
          date: { pickerAppearance: 'dayAndTime' },
        },
      })),
      {
        name: 'difficulty',
        type: 'select',
        options: ['easy', 'moderate', 'hard'],
        admin: { condition: (d) => d.kind === 'trail' },
      },
      {
        name: 'surface',
        type: 'select',
        options: ['paved', 'gravel', 'dirt', 'mixed'],
        admin: { condition: (d) => d.kind === 'trail' },
      },
      {
        name: 'trailTags',
        type: 'select',
        hasMany: true,
        options: ['scenic', 'riverfront', 'family', 'loop', 'shaded', 'climbing', 'bike', 'hike'],
        admin: { condition: (d) => d.kind === 'trail' },
      },
      {
        // Rainy-day briefing backups prefer indoor picks among stops, camps and events.
        name: 'indoor',
        type: 'checkbox',
        defaultValue: false,
        admin: { condition: (d) => ['stop', 'camp', 'event'].includes(d.kind) },
      },
      {
        name: 'utilityTags',
        type: 'select',
        hasMany: true,
        options: ['restArea', 'drinkingWater', 'dumpStation'],
        admin: { condition: (d) => d.kind === 'utility' },
      },
      { name: 'distanceM', type: 'number', min: 1 },
      { name: 'gainM', type: 'number', min: 0 },
      {
        name: 'route',
        type: 'json',
        validate: (v: unknown) => !v || line.safeParse(v).success || 'Expected GeoJSON LineString',
      },
      {
        name: 'profile',
        type: 'json',
        validate: (v: unknown) =>
          !v ||
          z
            .array(z.tuple([z.number().nonnegative(), z.number()]))
            .refine((a) => a.every(([x], i) => !i || x > a[i - 1][0]))
            .safeParse(v).success ||
          'Expected ascending [distance, elevation] pairs',
      },
    ],
    hooks: {
      beforeValidate: [
        ({ data, originalDoc }) => {
          const d = { ...originalDoc, ...data }
          if (
            d._status === 'published' &&
            ((d.kind === 'event' && !(Date.parse(d.endsAt) > Date.parse(d.startsAt))) ||
              (d.kind === 'trail' &&
                (!d.distanceM || !d.difficulty) &&
                !(
                  d.expiresAt &&
                  d.attribution === 'Google Places' &&
                  d.externalId?.startsWith('google-trail-')
                )) ||
              (d.sourceUrl && !d.attribution))
          )
            throw new Error('Check event times, trail stats and source attribution')
          return data
        },
      ],
    },
  },
  {
    slug: 'wanderwheel-cache',
    admin: { hidden: true },
    graphQL: false,
    access: {
      create: () => false,
      read: () => false,
      update: () => false,
      delete: () => false,
    },
    fields: [
      { name: 'cacheKey', type: 'text', required: true, unique: true, index: true },
      {
        name: 'kind',
        type: 'select',
        options: ['route', 'places', 'place-detail', 'gemini', 'osm', 'weather', 'ev', 'job'],
        required: true,
      },
      { name: 'payload', type: 'json', required: true },
      { name: 'expiresAt', type: 'date', required: true },
    ],
  },
]
