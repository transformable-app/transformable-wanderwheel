import configPromise from '@payload-config'
import { getPayload } from 'payload'

import type { Media } from '@/payload-types'

export async function getMediaByID(id: number | string): Promise<Media | null> {
  const payload = await getPayload({ config: configPromise })

  try {
    return (await payload.findByID({
      collection: 'media',
      id: String(id),
      depth: 0,
      overrideAccess: false,
    })) as Media
  } catch {
    return null
  }
}
