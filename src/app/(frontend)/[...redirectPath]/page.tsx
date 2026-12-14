import { PayloadRedirects } from '@/components/PayloadRedirects'

// Legacy URLs can have any number of segments. Resolve these at request time so
// a previous 404 does not hide a redirect added later in Payload.
export const dynamic = 'force-dynamic'

type Args = {
  params: Promise<{ redirectPath: string[] }>
}

export default async function LegacyRedirectPage({ params }: Args) {
  const { redirectPath } = await params
  return <PayloadRedirects url={`/${redirectPath.join('/')}`} />
}
