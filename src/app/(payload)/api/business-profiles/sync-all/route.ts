import {userHasCustomerRole} from '@/access/contentManagerRestrictions'
import configPromise from '@payload-config'
import { createLocalReq, getPayload } from 'payload'
import { revalidatePath, revalidateTag } from 'next/cache'
import { headers } from 'next/headers'

import { syncBusinessProfiles } from '@/jobs/syncBusinessProfiles'

export async function POST(): Promise<Response> {
  const payload = await getPayload({ config: configPromise })
  const requestHeaders = await headers()
  const { user } = await payload.auth({ headers: requestHeaders })

  if (!user || userHasCustomerRole(user)) {
    return Response.json({ message: 'Unauthorized' }, { status: 401 })
  }

  const req = await createLocalReq({ user }, payload)
  const result = await syncBusinessProfiles({ req })

  if ('revalidatePaths' in result && Array.isArray(result.revalidatePaths)) {
    for (const path of result.revalidatePaths) {
      if (typeof path === 'string' && path.startsWith('/')) {
        revalidatePath(path)
      }
    }
  }

  if ('succeeded' in result && typeof result.succeeded === 'number' && result.succeeded > 0) {
    revalidatePath('/posts')
    revalidateTag('posts-sitemap', 'max')
    revalidateTag('pages-sitemap', 'max')
  }

  return Response.json({
    ok: true,
    ...result,
  })
}
