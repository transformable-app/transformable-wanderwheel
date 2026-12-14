import type { Config, Plugin } from 'payload'

import { recordActivity } from '@/lib/activityLog'

const isExcludedCollection = (slug: string) =>
  ['trips', 'stops', 'rides', 'trip-shares'].includes(slug) ||
  slug === 'activity-log' ||
  slug === 'search'

export const activityLogPlugin: Plugin = (config: Config): Config => ({
  ...config,
  collections: config.collections?.map((collection) => {
    if (isExcludedCollection(collection.slug)) return collection

    const existing = collection.hooks || {}
    return {
      ...collection,
      hooks: {
        ...existing,
        afterChange: [
          ...(existing.afterChange || []),
          async ({ doc, operation, collection: resolvedCollection, req }) => {
            await recordActivity(req, {
              event: `admin.collection.${operation}`,
              targetCollection: resolvedCollection.slug,
              targetId: doc.id,
              targetLabel:
                typeof doc.title === 'string'
                  ? doc.title
                  : typeof doc.name === 'string'
                    ? doc.name
                    : undefined,
            })
            return doc
          },
        ],
        afterDelete: [
          ...(existing.afterDelete || []),
          async ({ doc, collection: resolvedCollection, req }) => {
            await recordActivity(req, {
              event: 'admin.collection.delete',
              targetCollection: resolvedCollection.slug,
              targetId: doc.id,
              targetLabel:
                typeof doc.title === 'string'
                  ? doc.title
                  : typeof doc.name === 'string'
                    ? doc.name
                    : undefined,
            })
          },
        ],
      },
    }
  }),
  globals: config.globals?.map((global) => {
    const existing = global.hooks || {}
    return {
      ...global,
      hooks: {
        ...existing,
        afterChange: [
          ...(existing.afterChange || []),
          async ({ global: resolvedGlobal, req }) => {
            await recordActivity(req, {
              event: 'admin.global.update',
              targetCollection: resolvedGlobal.slug,
            })
          },
        ],
      },
    }
  }),
})
