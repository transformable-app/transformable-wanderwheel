import { NextResponse } from 'next/server'

import { resolvePublicSiteURL } from '@/utilities/resolvePublicSiteURL'

/** Resolves at request time (Docker `SERVER_URL`, proxy headers, or env). */
export const dynamic = 'force-dynamic'

export async function GET() {
  return NextResponse.json({ url: await resolvePublicSiteURL() })
}
