import type { CollectionAfterChangeHook } from 'payload'

import type { BusinessProfile } from '@/payload-types'
import { mapBusinessProfileBlocks } from '@/utilities/businessProfileSync/mapBusinessProfileBlocks'
import type { BusinessProfileSyncData } from '@/utilities/businessProfileSync/types'

const CONTEXT_SKIP_CREATE_PAGE = 'skipBusinessProfilePageCreate'

const toSlug = (value: string): string => {
  const slug = value
    .trim()
    .replace(/([a-z])([A-Z])/g, '$1-$2')
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase()

  return slug || 'business-profile'
}

const getRelationID = (value: unknown): string | null => {
  if (typeof value === 'string') return value
  if (typeof value === 'number') return String(value)
  if (value && typeof value === 'object' && 'id' in value) {
    const id = (value as { id?: unknown }).id
    if (typeof id === 'string') return id
    if (typeof id === 'number') return String(id)
  }
  return null
}

const getUniquePageSlug = async ({
  baseSlug,
  req,
}: {
  baseSlug: string
  req: Parameters<CollectionAfterChangeHook>[0]['req']
}): Promise<string> => {
  let candidate = baseSlug
  let suffix = 2

  while (true) {
    const existing = await req.payload.find({
      collection: 'pages',
      depth: 0,
      limit: 1,
      overrideAccess: true,
      pagination: false,
      req,
      where: {
        slug: {
          equals: candidate,
        },
      },
    })

    if (existing.totalDocs === 0) return candidate

    candidate = `${baseSlug}-${suffix}`
    suffix += 1
  }
}

const getInitialSyncData = (doc: BusinessProfile): BusinessProfileSyncData => {
  const rawProfile =
    doc.rawProfile && typeof doc.rawProfile === 'object'
      ? (doc.rawProfile as Partial<BusinessProfileSyncData>)
      : null

  return {
    contact: rawProfile?.contact,
    fetchedAt: rawProfile?.fetchedAt || new Date().toISOString(),
    identity: {
      ...rawProfile?.identity,
      name: rawProfile?.identity?.name || doc.name,
    },
    location: {
      ...rawProfile?.location,
      mapsUrl: rawProfile?.location?.mapsUrl || doc.googleMapsUrl || undefined,
    },
    hours: rawProfile?.hours,
    menus: rawProfile?.menus,
    photos: rawProfile?.photos,
    popularTimes: rawProfile?.popularTimes,
    rating: rawProfile?.rating,
    reviews: rawProfile?.reviews,
    services: rawProfile?.services,
  }
}

export const createPageForBusinessProfile: CollectionAfterChangeHook<BusinessProfile> = async ({
  context,
  doc,
  operation,
  req,
}) => {
  if (operation !== 'create') return doc
  if (context[CONTEXT_SKIP_CREATE_PAGE]) return doc
  if (getRelationID(doc.page)) return doc

  const slug = await getUniquePageSlug({
    baseSlug: toSlug(doc.name),
    req,
  })
  const initialSyncData = getInitialSyncData(doc)

  const page = await req.payload.create({
    collection: 'pages',
    data: {
      _status: 'published',
      hero: {
        type: 'none',
      },
      layout: mapBusinessProfileBlocks({
        data: initialSyncData,
        profileID: doc.id,
      }) as never,
      slug,
      title: doc.name,
    },
    overrideAccess: true,
    req,
  })

  await req.payload.update({
    collection: 'business-profiles',
    context: {
      [CONTEXT_SKIP_CREATE_PAGE]: true,
    },
    data: {
      page: page.id,
    },
    id: doc.id,
    overrideAccess: true,
    req,
  })

  return doc
}
