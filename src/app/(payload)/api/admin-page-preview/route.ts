import {userHasCustomerRole} from '@/access/contentManagerRestrictions'
import configPromise from '@payload-config'
import { getPayload } from 'payload'
import { headers } from 'next/headers'
import { NextRequest, NextResponse } from 'next/server'

import { generatePreviewPath } from '@/utilities/generatePreviewPath'
import { resolvePublicSiteURL } from '@/utilities/resolvePublicSiteURL'

export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest): Promise<Response> {
  const payload = await getPayload({ config: configPromise })
  const requestHeaders = await headers()
  const { user } = await payload.auth({ headers: requestHeaders })

  if (!user || userHasCustomerRole(user)) {
    return Response.json({ message: 'Unauthorized' }, { status: 401 })
  }

  const { searchParams } = req.nextUrl
  const id = searchParams.get('id')
  let slug = searchParams.get('slug')

  if (!slug && id) {
    const page = await payload.findByID({
      id,
      collection: 'pages',
      depth: 0,
      overrideAccess: false,
      select: {
        slug: true,
      },
      user,
    })

    slug = page.slug
  }

  if (!slug) {
    return Response.json({ message: 'Missing page slug or id' }, { status: 400 })
  }

  const previewPath = generatePreviewPath({
    collection: 'pages',
    slug,
  })

  if (!previewPath) {
    return Response.json({ message: 'Unable to generate preview URL' }, { status: 400 })
  }

  return NextResponse.redirect(new URL(previewPath, await resolvePublicSiteURL()))
}
