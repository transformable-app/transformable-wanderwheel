import type { PayloadRequest, TaskConfig } from 'payload'
import { createHash } from 'node:crypto'

import type { Media, Page } from '@/payload-types'
import { fetchBusinessProfile } from '@/utilities/businessProfileSync/fetchBusinessProfile'
import { getBusinessProfileSyncEnabledFromEnv } from '@/utilities/businessProfileSync/env'
import { getBusinessProfileSyncOverrides } from '@/utilities/businessProfileSync/getBusinessProfileSyncOverrides'
import {
  getMaxPhotosToScrapeFromLayout,
  mapBusinessProfileBlocks,
  mergeBusinessProfileBlocks,
} from '@/utilities/businessProfileSync/mapBusinessProfileBlocks'
import {
  buildGoogleMapsPlaceUrl,
  resolveGooglePlaceIdForBusinessProfile,
} from '@/utilities/businessProfileSync/resolveGooglePlaceId'
import type { BusinessProfilePhoto, BusinessProfileSyncData } from '@/utilities/businessProfileSync/types'

const DEFAULT_SYNC_CRON = '0 */15 * * * *'
const DEFAULT_MAX_PROFILES_PER_RUN = 25
const DEFAULT_MEDIA_IMPORT_TIMEOUT_MS = 8000

const syncCron = process.env.BUSINESS_PROFILE_SYNC_CRON?.trim() || DEFAULT_SYNC_CRON
const mediaImportTimeoutMs = Number.parseInt(
  process.env.BUSINESS_PROFILE_MEDIA_IMPORT_TIMEOUT_MS ?? '',
  10,
)
const mediaImportTimeout = Number.isFinite(mediaImportTimeoutMs)
  ? Math.max(1000, mediaImportTimeoutMs)
  : DEFAULT_MEDIA_IMPORT_TIMEOUT_MS

const getString = (value: unknown): string => (typeof value === 'string' ? value.trim() : '')

const getNumber = (value: unknown): number | undefined =>
  typeof value === 'number' && Number.isFinite(value) ? value : undefined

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

const toErrorMessage = (err: unknown): string => (err instanceof Error ? err.message : String(err))

const getPagePath = (page: Pick<Page, 'slug'>): string | null => {
  const slug = getString(page.slug)
  if (!slug) return null

  return slug === 'home' ? '/' : `/${slug}`
}

const extensionByContentType: Record<string, string> = {
  'image/gif': 'gif',
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
}

const filenameExtensions = ['jpg', 'png', 'webp', 'gif'] as const

const getPhotoFilenameHash = (url: string): string =>
  createHash('sha256').update(url).digest('hex').slice(0, 16)

const toPhotoFilename = (hash: string, extension: string): string =>
  `business-profile-${hash}.${extension === 'jpeg' ? 'jpg' : extension}`

const getPhotoFilename = (url: string, contentType?: string | null): string => {
  const hash = getPhotoFilenameHash(url)
  const contentTypeExtension = contentType
    ? extensionByContentType[contentType.split(';')[0]!.toLowerCase()]
    : null
  const urlExtension = url.match(/\.(gif|jpe?g|png|webp)(?:[?#]|$)/i)?.[1]?.toLowerCase()
  const extension = contentTypeExtension ?? urlExtension ?? 'jpg'

  return toPhotoFilename(hash, extension)
}

const getPhotoFilenameCandidates = (url: string): string[] => {
  const hash = getPhotoFilenameHash(url)
  const urlExtension = url.match(/\.(gif|jpe?g|png|webp)(?:[?#]|$)/i)?.[1]?.toLowerCase()

  if (urlExtension) return [toPhotoFilename(hash, urlExtension)]

  return filenameExtensions.map((extension) => toPhotoFilename(hash, extension))
}

const findExistingPhotoMedia = async ({
  imageUrl,
  req,
  sourceUrl,
}: {
  imageUrl: string
  req: PayloadRequest
  sourceUrl: string
}): Promise<Media | undefined> => {
  const whereClauses = [
    {
      sourceUrl: {
        equals: sourceUrl,
      },
    },
    ...getPhotoFilenameCandidates(imageUrl).map((filename) => ({
      filename: {
        equals: filename,
      },
    })),
  ]

  const existing = await req.payload.find({
    collection: 'media',
    depth: 0,
    limit: 1,
    overrideAccess: true,
    req,
    where: {
      or: whereClauses,
    },
  })

  return existing.docs[0]
}

const setMediaSourceUrl = async ({
  media,
  req,
  sourceUrl,
}: {
  media: Media
  req: PayloadRequest
  sourceUrl: string
}): Promise<void> => {
  if (media.sourceUrl === sourceUrl) return

  await req.payload.update({
    collection: 'media',
    data: {
      sourceUrl,
    },
    id: media.id,
    overrideAccess: true,
    req,
  })
}

const importBusinessProfilePhotos = async ({
  data,
  req,
}: {
  data: BusinessProfileSyncData
  req: PayloadRequest
}): Promise<BusinessProfileSyncData> => {
  if (!data.photos?.length) return data

  const photos: BusinessProfilePhoto[] = []

  for (const photo of data.photos) {
    try {
      if (!photo.imageUrl) {
        photos.push(photo)
        continue
      }

      const sourceUrl = getString(photo.sourceUrl) || photo.imageUrl
      const existingMedia = await findExistingPhotoMedia({
        imageUrl: photo.imageUrl,
        req,
        sourceUrl,
      })

      if (existingMedia) {
        await setMediaSourceUrl({
          media: existingMedia,
          req,
          sourceUrl,
        })
        photos.push({ ...photo, media: existingMedia.id })
        continue
      }

      const response = await fetch(photo.imageUrl, {
        signal: AbortSignal.timeout(mediaImportTimeout),
      })

      if (!response.ok) {
        photos.push(photo)
        continue
      }

      const contentType = response.headers.get('content-type')
      if (!contentType?.startsWith('image/')) {
        photos.push(photo)
        continue
      }

      const filename = getPhotoFilename(photo.imageUrl, contentType)
      const existingByFilename = await req.payload.find({
        collection: 'media',
        depth: 0,
        limit: 1,
        overrideAccess: true,
        req,
        where: {
          filename: {
            equals: filename,
          },
        },
      })

      const existingFetchedMedia = existingByFilename.docs[0]
      if (existingFetchedMedia) {
        await setMediaSourceUrl({
          media: existingFetchedMedia,
          req,
          sourceUrl,
        })
        photos.push({ ...photo, media: existingFetchedMedia.id })
        continue
      }

      const dataBuffer = Buffer.from(await response.arrayBuffer())
      const media = await req.payload.create({
        collection: 'media',
        data: {
          alt: photo.caption || 'Business profile photo',
          sourceUrl,
        },
        file: {
          data: dataBuffer,
          mimetype: contentType.split(';')[0],
          name: filename,
          size: dataBuffer.byteLength,
        },
        overrideAccess: true,
        req,
      })

      photos.push({ ...photo, media: media.id })
    } catch (err) {
      req.payload.logger.warn(
        {
          err,
          imageUrl: photo.imageUrl,
        },
        'Unable to import business profile photo; keeping remote URL',
      )
      photos.push(photo)
    }
  }

  return {
    ...data,
    photos,
  }
}

const heroUpdateFromFirstProfilePhoto = (
  pageHero: unknown,
  photos: BusinessProfileSyncData['photos'],
): Page['hero'] | undefined => {
  const hero = pageHero && typeof pageHero === 'object' ? (pageHero as Page['hero']) : undefined
  if (getRelationID(hero?.media)) return undefined
  if (hero?.type === 'heroSlider') return undefined

  const mediaId = getRelationID(photos?.[0]?.media)
  if (!mediaId) return undefined

  return {
    ...(hero ?? {}),
    type: 'mediumImpact',
    media: mediaId,
  }
}

const syncLinkedPageBlocks = async ({
  profile,
  rawProfile,
  req,
}: {
  profile: Record<string, unknown>
  rawProfile: BusinessProfileSyncData
  req: PayloadRequest
}): Promise<string | null> => {
  const pageID = getRelationID(profile.page)
  const profileID = getRelationID(profile.id)

  if (!pageID || !profileID) return null

  const page = await req.payload.findByID({
    collection: 'pages',
    depth: 0,
    id: pageID,
    overrideAccess: true,
    req,
  })
  const existingBlocks = Array.isArray(page.layout) ? page.layout : []
  const replacementBlocks = mapBusinessProfileBlocks({
    data: rawProfile,
    existingBlocks,
    profileID,
  })

  const nextLayout = mergeBusinessProfileBlocks({
    existingBlocks,
    profileID,
    replacementBlocks,
  }) as never

  const nextHero = heroUpdateFromFirstProfilePhoto(page.hero, rawProfile.photos)

  await req.payload.update({
    collection: 'pages',
    context: {
      ...req.context,
      disableRevalidate: true,
    },
    data: {
      _status: 'published',
      layout: nextLayout,
      ...(nextHero ? { hero: nextHero as never } : {}),
    },
    id: pageID,
    overrideAccess: true,
    req,
  })

  return getPagePath(page)
}

export const syncBusinessProfiles = async ({ req }: { req: PayloadRequest }) => {
  const overrides = await getBusinessProfileSyncOverrides(req)
  const enabled = overrides.enabled ?? getBusinessProfileSyncEnabledFromEnv()

  if (!enabled) {
    return {
      revalidatePaths: [],
      reason: 'BUSINESS_PROFILE_SYNC_ENABLED is not true',
      skipped: true,
    }
  }

  const limit = Math.max(
    1,
    Math.min(100, Math.round(overrides.maxProfilesPerRun ?? DEFAULT_MAX_PROFILES_PER_RUN)),
  )

  const profiles = await req.payload.find({
    collection: 'business-profiles',
    depth: 0,
    limit,
    overrideAccess: true,
    pagination: false,
    req,
    where: {
      enabled: {
        equals: true,
      },
    },
  })

  let failed = 0
  const revalidatePaths = new Set<string>()
  let succeeded = 0

  for (const profile of profiles.docs) {
    const googleMapsUrl = getString(profile.googleMapsUrl)
    const googlePlaceId = getString(profile.googlePlaceId)
    const name = getString(profile.name)
    const pageID = getRelationID(profile.page)
    const profileIDForLayout = getRelationID(profile.id)

    let layout: unknown
    if (pageID && profileIDForLayout) {
      try {
        const pageForLayout = await req.payload.findByID({
          collection: 'pages',
          depth: 0,
          id: pageID,
          overrideAccess: true,
          req,
        })
        layout = pageForLayout.layout
      } catch {
        layout = undefined
      }
    }

    const blockPhotoCap =
      profileIDForLayout && layout
        ? getMaxPhotosToScrapeFromLayout(layout, profileIDForLayout)
        : undefined

    const maxPhotos =
      blockPhotoCap ??
      getNumber(profile.maxPhotos) ??
      overrides.maxPhotosPerProfile
    const maxReviews = getNumber(profile.maxReviews) ?? overrides.maxReviewsPerProfile

    try {
      const resolvedGooglePlaceId =
        googlePlaceId ||
        (await resolveGooglePlaceIdForBusinessProfile({
          googleMapsUrl,
          name,
        }))
      const syncUrl = resolvedGooglePlaceId
        ? buildGoogleMapsPlaceUrl({
            googlePlaceId: resolvedGooglePlaceId,
            query: name || googleMapsUrl,
          })
        : googleMapsUrl

      if (!syncUrl) {
        throw new Error('Business profile is missing googleMapsUrl and could not resolve googlePlaceId')
      }

      const result = await fetchBusinessProfile({
        fallbackName: name,
        maxPhotos,
        maxReviews,
        req,
        url: syncUrl,
      })
      const resultWithMedia = await importBusinessProfilePhotos({
        data: result,
        req,
      })

      const pagePath = await syncLinkedPageBlocks({
        profile: profile as unknown as Record<string, unknown>,
        rawProfile: resultWithMedia,
        req,
      })
      if (pagePath) revalidatePaths.add(pagePath)

      await req.payload.update({
        collection: 'business-profiles',
        data: {
          geocodedLocation: resultWithMedia.location?.coordinates,
          googleMapsUrl: syncUrl,
          googlePlaceId: resolvedGooglePlaceId || null,
          lastSyncedAt: resultWithMedia.fetchedAt,
          popularTimes: resultWithMedia.popularTimes,
          rawProfile: resultWithMedia,
          syncError: null,
          syncStatus: 'success',
          syncTransport: result.transport,
        },
        id: profile.id,
        overrideAccess: true,
        req,
      })

      succeeded += 1
    } catch (err) {
      failed += 1

      await req.payload.update({
        collection: 'business-profiles',
        data: {
          lastSyncedAt: new Date().toISOString(),
          syncError: toErrorMessage(err),
          syncStatus: 'failed',
        },
        id: profile.id,
        overrideAccess: true,
        req,
      })
    }
  }

  return {
    candidates: profiles.docs.length,
    failed,
    revalidatePaths: Array.from(revalidatePaths),
    succeeded,
  }
}

export const syncBusinessProfilesTask: TaskConfig = {
  slug: 'sync-business-profiles',
  label: 'Sync Business Profiles',
  schedule: [
    {
      cron: syncCron,
      hooks: {
        beforeSchedule: async ({ defaultBeforeSchedule, jobStats, queueable, req }) => {
          const overrides = await getBusinessProfileSyncOverrides(req)
          const enabled = overrides.enabled ?? getBusinessProfileSyncEnabledFromEnv()

          if (!enabled) {
            return {
              input: {},
              shouldSchedule: false,
              waitUntil: queueable.waitUntil,
            }
          }

          return defaultBeforeSchedule({
            defaultBeforeSchedule,
            jobStats,
            queueable,
            req,
          })
        },
      },
      queue: 'business-profiles',
    },
  ],
  handler: async ({ req }) => {
    return {
      output: await syncBusinessProfiles({ req }),
    }
  },
}
