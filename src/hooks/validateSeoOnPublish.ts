import type { CollectionBeforeChangeHook } from 'payload'

export const validateSeoOnPublish: CollectionBeforeChangeHook = async ({ data, operation, originalDoc, req }) => {
  if ((operation !== 'create' && operation !== 'update') || data?._status !== 'published') return data
  const settings = await req.payload.findGlobal({ slug: 'seo-settings', depth: 0, overrideAccess: true, req })
  if (!settings.strictPublishingChecks) return data
  const meta = { ...(originalDoc?.meta || {}), ...(data.meta || {}) }
  if (!meta.title?.trim() || !meta.description?.trim()) {
    throw new Error('Strict SEO publishing checks require an SEO title and meta description.')
  }
  return data
}
