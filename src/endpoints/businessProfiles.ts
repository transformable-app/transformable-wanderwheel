import {adminOnly} from '@/access/adminOnly'
import type { Endpoint } from 'payload'
import { APIError } from 'payload'

import { syncBusinessProfiles } from '@/jobs/syncBusinessProfiles'

export const syncBusinessProfilesEndpoint: Endpoint = {
  path: '/business-profiles/sync-all',
  method: 'post',
  handler: async (req) => {
    if (!adminOnly({req})) {
      throw new APIError('Unauthorized', 401)
    }

    const result = await syncBusinessProfiles({ req })

    return Response.json({
      ok: true,
      ...result,
    })
  },
}

export const businessProfileEndpoints: Endpoint[] = [syncBusinessProfilesEndpoint]
