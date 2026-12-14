import { createHash } from 'node:crypto'

import type { BusinessInfoRowKey } from '@/blocks/BusinessProfileBlocks/businessInfoFields'
import { BUSINESS_INFO_ROW_KEYS } from '@/blocks/BusinessProfileBlocks/businessInfoFields'
import { lexicalParagraph } from '@/utilities/lexicalParagraph'

import { coerceMaxPhotosToScrape } from './coerceMaxPhotosToScrape'
import { preserveEditorControlledFields } from './preserveEditorControlledFields'
import type {
  BusinessProfileReview,
  BusinessProfileSyncData,
} from './types'

type BusinessInfoLinkRow = { linkText: string; show: boolean; url: string }

type BusinessInfoTextRow = { show: boolean; value: string }

type BusinessProfileBlockType =
  | 'businessHours'
  | 'businessInfo'
  | 'businessMap'
  | 'businessPhotos'
  | 'businessPopularTimes'
  | 'businessQA'
  | 'businessReviews'
  | 'businessServices'

type BusinessProfilePageBlock = {
  blockType: BusinessProfileBlockType
  heading: string
  aboutBusiness?: unknown
  items?: Array<{
    description?: string
    image?: number | string
    imageUrl?: string
    label: string
    photoKey?: string
    reviewKey?: string
    serviceItemKey?: string
    serviceTab?: 'amenity' | 'menu' | 'service'
    show?: boolean
    url?: string
    value?: string
  }>
  maxPhotosToScrape?: number
  minimumRating?: number
  rawSection?: unknown
  summary?: unknown
  sync: {
    lastSyncedAt: string
    profile: string
  }
} & Partial<Record<BusinessInfoRowKey, BusinessInfoLinkRow | BusinessInfoTextRow>>

const syncProfileIdFromGroup = (sync: unknown): string | undefined => {
  if (!sync || typeof sync !== 'object') return undefined
  const profile = (sync as { profile?: unknown }).profile
  if (typeof profile === 'string') return profile
  if (typeof profile === 'number') return String(profile)
  if (profile && typeof profile === 'object' && 'id' in profile) {
    const id = (profile as { id?: unknown }).id
    if (typeof id === 'string') return id
    if (typeof id === 'number') return String(id)
  }
  return undefined
}

const findExistingBlockForProfile = (
  existingBlocks: unknown[] | undefined,
  blockType: BusinessProfileBlockType,
  profileID: string,
): Record<string, unknown> | undefined => {
  if (!existingBlocks) return undefined
  for (const block of existingBlocks) {
    if (!block || typeof block !== 'object') continue
    const b = block as { blockType?: string; sync?: unknown }
    if (b.blockType !== blockType) continue
    if (syncProfileIdFromGroup(b.sync) === profileID) {
      return block as Record<string, unknown>
    }
  }
  return undefined
}

/** Layout blocks: read Business Photos scrape cap for this profile (if the block exists on the page). */
export const getMaxPhotosToScrapeFromLayout = (
  layout: unknown,
  profileID: string,
): number | undefined => {
  if (!Array.isArray(layout)) return undefined
  for (const block of layout) {
    if (!block || typeof block !== 'object') continue
    const b = block as Record<string, unknown>
    if (b.blockType !== 'businessPhotos') continue
    if (syncProfileIdFromGroup(b.sync) !== profileID) continue
    const coerced = coerceMaxPhotosToScrape(b.maxPhotosToScrape)
    if (coerced !== undefined) return coerced
  }
  return undefined
}

const DEFAULT_REVIEW_MINIMUM_RATING = 4

const clampReviewMinimumRating = (value: unknown): number => {
  if (typeof value !== 'number' || !Number.isFinite(value)) return DEFAULT_REVIEW_MINIMUM_RATING
  return Math.min(5, Math.max(1, Math.round(value)))
}

export const makeReviewSyncKey = (review: BusinessProfileReview): string =>
  createHash('sha256')
    .update(
      [review.author ?? '', review.publishedAt ?? '', (review.text ?? '').slice(0, 280)].join('\x1e'),
      'utf8',
    )
    .digest('hex')
    .slice(0, 32)

type ServiceItemKind = 'amenity' | 'menu' | 'service'

const makeServiceItemSyncKey = (kind: ServiceItemKind, parts: string[]): string =>
  createHash('sha256')
    .update([kind, ...parts].join('\x1e'), 'utf8')
    .digest('hex')
    .slice(0, 32)

const makePhotoSyncKey = (photo: {
  caption?: string
  imageUrl?: string
  sourceUrl?: string
}): string =>
  createHash('sha256')
    .update(
      [photo.sourceUrl ?? '', photo.imageUrl ?? '', (photo.caption ?? '').slice(0, 120)].join('\x1e'),
      'utf8',
    )
    .digest('hex')
    .slice(0, 32)

const DEFAULT_MAX_PHOTOS_TO_SCRAPE = 12

const hasPopularTimesData = (data: BusinessProfileSyncData['popularTimes']): boolean =>
  Boolean(
    typeof data?.currentPopularity === 'number' ||
      data?.weekly?.some((day) => day.data.some((value) => value > 0)) ||
      data?.waitTimes?.some((day) => day.data.some((value) => value > 0)),
  )

const makeBlock = ({
  blockType,
  data,
  heading,
  items,
  profileID,
  rawSection,
  summary,
}: {
  blockType: BusinessProfileBlockType
  data: BusinessProfileSyncData
  heading: string
  items?: BusinessProfilePageBlock['items']
  profileID: string
  rawSection?: unknown
  summary?: unknown
}): BusinessProfilePageBlock => ({
  blockType,
  heading,
  items,
  rawSection: rawSection ?? data,
  summary,
  sync: {
    lastSyncedAt: data.fetchedAt,
    profile: profileID,
  },
})

const formatTimeSpent = (timeSpent?: [number, number]): string | undefined => {
  if (!timeSpent) return undefined

  const [min, max] = timeSpent
  if (min === max) return `${min} min`

  return `${min}-${max} min`
}

const buildDirectionsUrl = (address?: string): string | undefined =>
  address
    ? `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(address)}`
    : undefined

const buildBusinessInfoFields = (
  data: BusinessProfileSyncData,
): Partial<Record<BusinessInfoRowKey, BusinessInfoLinkRow | BusinessInfoTextRow>> => {
  const fields: Partial<Record<BusinessInfoRowKey, BusinessInfoLinkRow | BusinessInfoTextRow>> = {}

  if (data.identity?.name) {
    fields.name = { show: true, value: data.identity.name }
  }
  if (data.identity?.categories?.length) {
    fields.categories = { show: true, value: data.identity.categories.join(', ') }
  }
  if (data.rating?.value != null) {
    const ratingParts = [String(data.rating.value)]
    if (data.rating.count != null) {
      ratingParts.push(`${data.rating.count} reviews`)
    }
    fields.rating = {
      show: true,
      value: ratingParts.join(' / '),
    }
  }
  if (data.rating?.priceLevel) {
    fields.priceLevel = { show: true, value: data.rating.priceLevel }
  }
  if (data.identity?.ownerName) {
    fields.owner = { show: true, value: data.identity.ownerName }
  }
  if (data.contact?.phone) {
    fields.phone = { show: true, value: data.contact.phone }
  }
  if (data.contact?.website) {
    fields.website = { show: true, linkText: 'Visit website', url: data.contact.website }
  }
  if (data.contact?.menuUrl) {
    fields.menu = { show: true, linkText: 'View menu', url: data.contact.menuUrl }
  }
  if (data.contact?.appointmentUrl) {
    fields.appointments = {
      show: true,
      linkText: 'Book appointment',
      url: data.contact.appointmentUrl,
    }
  }
  if (data.location?.address) {
    fields.address = { show: true, value: data.location.address }
  }
  if (data.location?.city) {
    fields.city = { show: true, value: data.location.city }
  }
  if (data.location?.region) {
    fields.region = { show: true, value: data.location.region }
  }
  if (data.location?.postalCode) {
    fields.postalCode = { show: true, value: data.location.postalCode }
  }
  if (data.location?.plusCode) {
    fields.plusCode = { show: true, value: data.location.plusCode }
  }
  if (data.hours?.openNow !== undefined) {
    fields.openNow = { show: true, value: data.hours.openNow ? 'Yes' : 'No' }
  }
  if (data.popularTimes?.currentPopularity !== undefined) {
    fields.currentPopularity = {
      show: true,
      value: `${data.popularTimes.currentPopularity}% busy`,
    }
  }
  const typicalVisit = formatTimeSpent(data.popularTimes?.timeSpent)
  if (typicalVisit) {
    fields.typicalVisit = { show: true, value: typicalVisit }
  }

  return fields
}

const mergeBusinessInfoBlock = (
  existing: Record<string, unknown>,
  replacement: Record<string, unknown>,
): Record<string, unknown> => {
  const merged: Record<string, unknown> = { ...replacement }

  for (const key of BUSINESS_INFO_ROW_KEYS) {
    const nextRow = merged[key] as { show?: boolean } | undefined
    const prevRow = existing[key] as { show?: boolean } | undefined

    if (nextRow && prevRow && typeof prevRow.show === 'boolean') {
      merged[key] = { ...nextRow, show: prevRow.show }
    }
  }

  return preserveEditorControlledFields(existing, merged)
}

const mergeBusinessReviewsBlock = (
  existing: Record<string, unknown>,
  replacement: Record<string, unknown>,
): Record<string, unknown> => {
  const merged: Record<string, unknown> = { ...replacement }

  if (typeof existing.minimumRating === 'number') {
    merged.minimumRating = existing.minimumRating
  }

  const nextItems = merged.items
  const prevItems = existing.items
  if (!Array.isArray(nextItems) || nextItems.length === 0) {
    if (Array.isArray(prevItems) && prevItems.length > 0) {
      merged.items = prevItems
    }

    return preserveEditorControlledFields(existing, merged)
  }

  const showByKey = new Map<string, boolean>()
  if (Array.isArray(prevItems)) {
    for (const item of prevItems) {
      if (!item || typeof item !== 'object') continue
      const row = item as { reviewKey?: unknown; show?: unknown }
      if (typeof row.reviewKey === 'string' && typeof row.show === 'boolean') {
        showByKey.set(row.reviewKey, row.show)
      }
    }
  }

  merged.items = nextItems.map((item) => {
    if (!item || typeof item !== 'object') return item
    const row = item as { reviewKey?: unknown; show?: unknown }
    if (typeof row.reviewKey !== 'string') return item
    const prevShow = showByKey.get(row.reviewKey)
    if (typeof prevShow === 'boolean') {
      return { ...row, show: prevShow }
    }
    return item
  })

  return preserveEditorControlledFields(existing, merged)
}

const mergeBusinessServicesBlock = (
  existing: Record<string, unknown>,
  replacement: Record<string, unknown>,
): Record<string, unknown> => {
  const merged: Record<string, unknown> = { ...replacement }

  const nextItems = merged.items
  const prevItems = existing.items
  if (!Array.isArray(nextItems)) return preserveEditorControlledFields(existing, merged)

  const showByKey = new Map<string, boolean>()
  if (Array.isArray(prevItems)) {
    for (const item of prevItems) {
      if (!item || typeof item !== 'object') continue
      const row = item as { serviceItemKey?: unknown; show?: unknown }
      if (typeof row.serviceItemKey === 'string' && typeof row.show === 'boolean') {
        showByKey.set(row.serviceItemKey, row.show)
      }
    }
  }

  merged.items = nextItems.map((item) => {
    if (!item || typeof item !== 'object') return item
    const row = item as { serviceItemKey?: unknown; show?: unknown }
    if (typeof row.serviceItemKey !== 'string') return item
    const prevShow = showByKey.get(row.serviceItemKey)
    if (typeof prevShow === 'boolean') {
      return { ...row, show: prevShow }
    }
    return item
  })

  return preserveEditorControlledFields(existing, merged)
}

const mergeBusinessPhotosBlock = (
  existing: Record<string, unknown>,
  replacement: Record<string, unknown>,
): Record<string, unknown> => {
  const merged: Record<string, unknown> = { ...replacement }

  const fromExisting = coerceMaxPhotosToScrape(existing.maxPhotosToScrape)
  const fromReplacement = coerceMaxPhotosToScrape(replacement.maxPhotosToScrape)
  merged.maxPhotosToScrape = fromExisting ?? fromReplacement ?? DEFAULT_MAX_PHOTOS_TO_SCRAPE

  const nextItems = merged.items
  const prevItems = existing.items
  if (!Array.isArray(nextItems)) return preserveEditorControlledFields(existing, merged)

  const showByKey = new Map<string, boolean>()
  if (Array.isArray(prevItems)) {
    for (const item of prevItems) {
      if (!item || typeof item !== 'object') continue
      const row = item as { photoKey?: unknown; show?: unknown }
      if (typeof row.photoKey === 'string' && typeof row.show === 'boolean') {
        showByKey.set(row.photoKey, row.show)
      }
    }
  }

  merged.items = nextItems.map((item) => {
    if (!item || typeof item !== 'object') return item
    const row = item as { photoKey?: unknown; show?: unknown }
    if (typeof row.photoKey !== 'string') return item
    const prevShow = showByKey.get(row.photoKey)
    if (typeof prevShow === 'boolean') {
      return { ...row, show: prevShow }
    }
    return item
  })

  return preserveEditorControlledFields(existing, merged)
}

export const mapBusinessProfileBlocks = ({
  data,
  existingBlocks,
  profileID,
}: {
  data: BusinessProfileSyncData
  existingBlocks?: unknown[]
  profileID: string
}): BusinessProfilePageBlock[] => {
  const existingReviewsBlock = findExistingBlockForProfile(
    existingBlocks,
    'businessReviews',
    profileID,
  )
  const minimumRating = clampReviewMinimumRating(existingReviewsBlock?.minimumRating)

  const blocks: BusinessProfilePageBlock[] = [
    {
      blockType: 'businessInfo',
      heading: 'Business Information',
      ...buildBusinessInfoFields(data),
      ...(data.identity?.description
        ? { aboutBusiness: lexicalParagraph(data.identity.description) }
        : {}),
      rawSection: {
        contact: data.contact,
        identity: data.identity,
        location: data.location,
        rating: data.rating,
        relatedPlaces: data.relatedPlaces,
      },
      sync: {
        lastSyncedAt: data.fetchedAt,
        profile: profileID,
      },
    },
  ]

  if (data.hours) {
    blocks.push(
      makeBlock({
        blockType: 'businessHours',
        data,
        heading: 'Hours',
        profileID,
        rawSection: data.hours,
      }),
    )
  }

  if (hasPopularTimesData(data.popularTimes)) {
    blocks.push(
      makeBlock({
        blockType: 'businessPopularTimes',
        data,
        heading: 'Popular Times',
        items: [
          data.popularTimes?.currentPopularity === undefined
            ? null
            : {
                label: 'Live busyness',
                value: `${data.popularTimes.currentPopularity}% busy`,
              },
          data.popularTimes?.timeSpent
            ? {
                label: 'Typical visit',
                value: formatTimeSpent(data.popularTimes.timeSpent),
              }
            : null,
        ].filter((item): item is { label: string; value: string } => Boolean(item?.value)),
        profileID,
        rawSection: data.popularTimes,
      }),
    )
  }

  if (data.menus?.length || data.services?.length || data.amenities?.length) {
    blocks.push(
      makeBlock({
        blockType: 'businessServices',
        data,
        heading: data.menus?.length ? 'Menus, Services and Amenities' : 'Services and Amenities',
        items: [
          ...(data.menus ?? []).map((menu) => ({
            description: menu.description,
            imageUrl: menu.imageUrl,
            label: menu.name,
            serviceItemKey: makeServiceItemSyncKey('menu', [
              menu.name,
              menu.url ?? '',
              menu.description ?? '',
            ]),
            serviceTab: 'menu' as const,
            show: true,
            url: menu.url,
            value: menu.url ? 'View menu' : undefined,
          })),
          ...(data.services ?? []).map((service) => ({
            description: service.description,
            label: service.name,
            serviceItemKey: makeServiceItemSyncKey('service', [
              service.name,
              service.description ?? '',
            ]),
            serviceTab: 'service' as const,
            show: true,
          })),
          ...(data.amenities ?? []).map((amenity) => ({
            label: amenity,
            serviceItemKey: makeServiceItemSyncKey('amenity', [amenity]),
            serviceTab: 'amenity' as const,
            show: true,
          })),
        ],
        profileID,
        rawSection: {
          amenities: data.amenities,
          menus: data.menus,
          services: data.services,
        },
      }),
    )
  }

  if (data.questions?.length) {
    blocks.push(
      makeBlock({
        blockType: 'businessQA',
        data,
        heading: 'Questions and Answers',
        items: data.questions.map((question, index) => ({
          description: question.answer,
          label: question.question || `Question ${index + 1}`,
        })),
        profileID,
        rawSection: data.questions,
      }),
    )
  }

  if (data.location?.mapsUrl) {
    blocks.push(
      makeBlock({
        blockType: 'businessMap',
        data,
        heading: 'Location',
        items: [
          data.location.address
            ? {
                label: 'Address',
                value: data.location.address,
              }
            : null,
          data.location.coordinates
            ? null
            : null,
          {
            label: 'Open in Google Maps',
            url: data.location.mapsUrl,
            value: 'Open map',
          },
          data.location.address
            ? {
                label: 'Get directions',
                url: buildDirectionsUrl(data.location.address),
                value: 'Directions',
              }
            : null,
        ].filter((item): item is { label: string; url?: string; value: string } =>
          Boolean(item?.value),
        ),
        profileID,
        rawSection: data.location,
      }),
    )
  }

  if (data.photos?.length) {
    blocks.push({
      ...makeBlock({
        blockType: 'businessPhotos',
        data,
        heading: 'Photos',
        items: data.photos.map((photo, index) => ({
          description: photo.caption,
          image: photo.media,
          imageUrl: photo.imageUrl,
          label: photo.caption || `Photo ${index + 1}`,
          photoKey: makePhotoSyncKey(photo),
          show: true,
          url: photo.sourceUrl || photo.imageUrl,
        })),
        profileID,
        rawSection: data.photos,
      }),
      maxPhotosToScrape: DEFAULT_MAX_PHOTOS_TO_SCRAPE,
    })
  }

  if (data.reviews?.length || data.rating?.value) {
    const sourceReviews = data.reviews ?? []
    // Google Maps search responses can provide review snippets without each review's star rating.
    // Keep those snippets; the configured minimum only applies when Google supplies a rating.
    const filteredReviews = sourceReviews.filter(
      (review) => review.rating === undefined || review.rating >= minimumRating,
    )

    blocks.push({
      blockType: 'businessReviews',
      heading: 'Reviews',
      items: filteredReviews.length
        ? filteredReviews.map((review, index) => ({
            description: review.text,
            label: review.author || `Review ${index + 1}`,
            reviewKey: makeReviewSyncKey(review),
            show: true,
            value: review.rating ? `${review.rating} stars` : undefined,
          }))
        : undefined,
      minimumRating,
      rawSection: {
        rating: data.rating,
        reviews: data.reviews,
      },
      sync: {
        lastSyncedAt: data.fetchedAt,
        profile: profileID,
      },
    })
  }

  return blocks
}

const businessProfileBlockTypes = new Set<BusinessProfileBlockType>([
  'businessInfo',
  'businessHours',
  'businessPopularTimes',
  'businessPhotos',
  'businessReviews',
  'businessServices',
  'businessQA',
  'businessMap',
])

export const mergeBusinessProfileBlocks = ({
  existingBlocks,
  profileID,
  replacementBlocks,
}: {
  existingBlocks: unknown[]
  profileID: string
  replacementBlocks: BusinessProfilePageBlock[]
}): unknown[] => {
  const replacementsByType = new Map(
    replacementBlocks.map((block) => [block.blockType, block] as const),
  )
  const seenTypes = new Set<string>()

  const mergedBlocks = existingBlocks.map((block) => {
    if (!block || typeof block !== 'object') return block

    const typedBlock = block as {
      blockType?: string
      sync?: {
        profile?: unknown
      }
    }

    if (
      !businessProfileBlockTypes.has(typedBlock.blockType as BusinessProfileBlockType) ||
      typedBlock.sync?.profile !== profileID
    ) {
      return block
    }

    const replacement = replacementsByType.get(typedBlock.blockType as BusinessProfileBlockType)
    if (!replacement) return block

    if (typedBlock.blockType) {
      seenTypes.add(typedBlock.blockType)
    }

    if (typedBlock.blockType === 'businessInfo') {
      return mergeBusinessInfoBlock(
        typedBlock as Record<string, unknown>,
        replacement as Record<string, unknown>,
      )
    }

    if (typedBlock.blockType === 'businessReviews') {
      return mergeBusinessReviewsBlock(
        typedBlock as Record<string, unknown>,
        replacement as Record<string, unknown>,
      )
    }

    if (typedBlock.blockType === 'businessServices') {
      return mergeBusinessServicesBlock(
        typedBlock as Record<string, unknown>,
        replacement as Record<string, unknown>,
      )
    }

    if (typedBlock.blockType === 'businessPhotos') {
      return mergeBusinessPhotosBlock(
        typedBlock as Record<string, unknown>,
        replacement as Record<string, unknown>,
      )
    }

    return preserveEditorControlledFields(
      typedBlock as Record<string, unknown>,
      replacement as Record<string, unknown>,
    )
  })

  for (const replacement of replacementBlocks) {
    if (!seenTypes.has(replacement.blockType)) {
      mergedBlocks.push(replacement)
    }
  }

  return mergedBlocks
}
