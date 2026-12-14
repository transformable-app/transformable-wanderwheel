import configPromise from '@payload-config'
import { getPayload } from 'payload'
import { unstable_cache } from 'next/cache'

export async function getRedirects(depth = 1) {
  const payload = await getPayload({ config: configPromise })

  const { docs: redirects } = await payload.find({
    collection: 'redirects',
    depth,
    limit: 0,
    pagination: false,
    overrideAccess: false,
  })

  return redirects
}

/**
 * Returns a unstable_cache function mapped with the cache tag for 'redirects'.
 *
 * Cache all redirects together to avoid multiple fetches.
 */
export const getCachedRedirects = () =>
  unstable_cache(async () => getRedirects(), ['redirects'], {
    tags: ['redirects'],
  })

// An unpopulated relationship contains a document ID, not its slug.
export async function getRedirectDocument(collection: 'pages' | 'posts', id: string) {
  const payload = await getPayload({ config: configPromise })
  return payload.findByID({
    collection,
    id,
    depth: 0,
    select: { slug: true },
    disableErrors: true,
    overrideAccess: false,
  })
}
