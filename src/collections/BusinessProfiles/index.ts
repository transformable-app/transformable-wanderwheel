import type { CollectionConfig, GeneratePreviewURL } from 'payload'

import {
  adminAuthenticatedAndNotContentManager,
  authenticatedAndNotContentManager,
  userHasRestrictedManagerRole,
} from '@/access/contentManagerRestrictions'
import { generatePreviewPath } from '@/utilities/generatePreviewPath'
import { createPageForBusinessProfile } from './hooks/createPageForBusinessProfile'

const syncStatusOptions = [
  { label: 'Idle', value: 'idle' },
  { label: 'Success', value: 'success' },
  { label: 'Partial', value: 'partial' },
  { label: 'Failed', value: 'failed' },
] as const

const getRelationshipID = (value: unknown): number | string | null => {
  if (typeof value === 'string' || typeof value === 'number') return value

  if (value && typeof value === 'object' && 'id' in value) {
    const id = (value as { id?: unknown }).id

    if (typeof id === 'string' || typeof id === 'number') return id
  }

  return null
}

const getPageSlug = async (
  value: unknown,
  { req }: Parameters<GeneratePreviewURL>[1],
): Promise<null | string> => {
  if (value && typeof value === 'object' && 'slug' in value) {
    const slug = (value as { slug?: unknown }).slug

    if (typeof slug === 'string') return slug
  }

  const id = getRelationshipID(value)

  if (!id) return null

  const page = await req.payload.findByID({
    id,
    collection: 'pages',
    depth: 0,
    overrideAccess: false,
    req,
    select: {
      slug: true,
    },
    user: req.user,
  })

  return page.slug
}

export const BusinessProfiles: CollectionConfig = {
  slug: 'business-profiles',
  admin: {
    components: {
      beforeList: ['@/components/Admin/SyncBusinessProfilesAllButton#SyncBusinessProfilesAllButton'],
    },
    defaultColumns: ['name', 'page', 'enabled', 'syncStatus', 'lastSyncedAt'],
    group: 'Content',
    hidden: ({ user }) => Boolean(user && userHasRestrictedManagerRole(user)),
    preview: async (data, options) => {
      const slug = await getPageSlug(data.page, options)

      if (!slug) return null

      return generatePreviewPath({
        collection: 'pages',
        req: options.req,
        slug,
      })
    },
    useAsTitle: 'name',
  },
  access: {
    admin: adminAuthenticatedAndNotContentManager,
    create: authenticatedAndNotContentManager,
    delete: authenticatedAndNotContentManager,
    read: authenticatedAndNotContentManager,
    update: authenticatedAndNotContentManager,
  },
  fields: [
    {
      name: 'name',
      type: 'text',
      required: true,
    },
    {
      name: 'enabled',
      type: 'checkbox',
      defaultValue: true,
      admin: {
        position: 'sidebar',
      },
    },
    {
      name: 'page',
      type: 'relationship',
      relationTo: 'pages',
      admin: {
        components: {
          Cell: '@/components/Admin/BusinessProfilePageCell#BusinessProfilePageCell',
        },
        description:
          'Payload page whose synced profile blocks should be refreshed. If empty on create, a page is created automatically.',
        position: 'sidebar',
      },
    },
    {
      type: 'tabs',
      tabs: [
        {
          label: 'Google Profile',
          fields: [
            {
              name: 'googleMapsUrl',
              type: 'text',
              admin: {
                description:
                  'Google Maps profile URL used as a fallback. Sync stores a Places API URL after resolving the Place ID.',
              },
            },
            {
              name: 'googlePlaceId',
              type: 'text',
              admin: {
                description:
                  'Resolved from the Google Places API during sync and used to build a stable Maps URL.',
                readOnly: true,
              },
            },
            {
              name: 'geocodedLocation',
              label: 'Geocoded Location',
              type: 'group',
              admin: {
                description: 'Latest latitude and longitude resolved from the Google Maps payload.',
                readOnly: true,
              },
              fields: [
                {
                  name: 'lat',
                  type: 'number',
                  admin: {
                    readOnly: true,
                  },
                },
                {
                  name: 'lng',
                  type: 'number',
                  admin: {
                    readOnly: true,
                  },
                },
              ],
            },
          ],
        },
        {
          label: 'Sync',
          fields: [
            {
              name: 'syncStatus',
              type: 'select',
              defaultValue: 'idle',
              options: [...syncStatusOptions],
              admin: {
                readOnly: true,
              },
            },
            {
              name: 'syncTransport',
              type: 'select',
              options: [
                { label: 'Firecrawl', value: 'firecrawl' },
                { label: 'Direct', value: 'direct' },
              ],
              admin: {
                readOnly: true,
              },
            },
            {
              name: 'lastSyncedAt',
              type: 'date',
              admin: {
                date: {
                  pickerAppearance: 'dayAndTime',
                },
                readOnly: true,
              },
            },
            {
              name: 'syncError',
              type: 'textarea',
              admin: {
                readOnly: true,
                rows: 5,
              },
            },
            {
              name: 'maxPhotos',
              type: 'number',
              min: 0,
              admin: {
                description:
                  'Optional per-profile photo sync limit. Leave empty to use the global setting.',
              },
            },
            {
              name: 'maxReviews',
              type: 'number',
              min: 0,
              admin: {
                description:
                  'Optional per-profile review sync limit. Leave empty to use the global setting.',
              },
            },
          ],
        },
        {
          label: 'Snapshots',
          fields: [
            {
              name: 'rawProfile',
              type: 'json',
              admin: {
                description:
                  'Latest normalized business profile snapshot produced by the sync job.',
                readOnly: true,
              },
            },
            {
              name: 'popularTimes',
              label: 'Popular Times',
              type: 'group',
              admin: {
                description: 'Latest normalized Google Maps popular-times data.',
                readOnly: true,
              },
              fields: [
                {
                  name: 'currentPopularity',
                  type: 'number',
                  max: 100,
                  min: 0,
                  admin: {
                    readOnly: true,
                  },
                },
                {
                  name: 'timeSpent',
                  type: 'json',
                  admin: {
                    description: 'Estimated visit duration in minutes as [min, max].',
                    readOnly: true,
                  },
                },
                {
                  name: 'weekly',
                  type: 'json',
                  admin: {
                    description: 'Seven-day hourly popularity matrix from Google Maps.',
                    readOnly: true,
                  },
                },
                {
                  name: 'waitTimes',
                  type: 'json',
                  admin: {
                    description: 'Optional seven-day hourly wait-time matrix in minutes.',
                    readOnly: true,
                  },
                },
              ],
            },
          ],
        },
      ],
    },
  ],
  hooks: {
    afterChange: [createPageForBusinessProfile],
  },
}
