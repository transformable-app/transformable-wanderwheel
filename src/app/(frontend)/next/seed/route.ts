import configPromise from '@payload-config'
import { adminAuthenticatedAndNotContentManager } from '@/access/contentManagerRestrictions'
import { seed } from '@/endpoints/seed'
import { createLocalReq, getPayload } from 'payload'
import { headers } from 'next/headers'

export const maxDuration = 60

export async function POST(): Promise<Response> {
  const payload = await getPayload({ config: configPromise })
  const requestHeaders = await headers()

  const { user } = await payload.auth({ headers: requestHeaders })

  if (!user) {
    return new Response('Action forbidden.', { status: 403 })
  }

  try {
    const payloadReq = await createLocalReq({ user }, payload)

    const canSeed = await adminAuthenticatedAndNotContentManager({ req: payloadReq })
    if (!canSeed) {
      return new Response('Action forbidden.', { status: 403 })
    }

    await seed({ payload, req: payloadReq })

    return Response.json({ success: true })
  } catch (e) {
    payload.logger.error({ err: e, message: 'Error seeding data' })
    return new Response('Error seeding data.', { status: 500 })
  }
}
