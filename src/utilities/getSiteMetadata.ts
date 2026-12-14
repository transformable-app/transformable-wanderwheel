import { getCachedGlobal } from './getGlobals'

const DEFAULT_SITE_DESCRIPTION = 'An open-source website built with Payload and Next.js.'
const DEFAULT_SITE_NAME = 'Payload Website Template'

type FooterMetadataFields = {
  brandDescription?: string | null
  brandName?: string | null
}

export const getSiteMetadata = async () => {
  const getFooter = getCachedGlobal('footer', 0)
  const footer = (await getFooter()) as FooterMetadataFields | null

  const siteName = footer?.brandName?.trim() || DEFAULT_SITE_NAME
  const siteDescription = footer?.brandDescription?.trim() || DEFAULT_SITE_DESCRIPTION

  return {
    siteDescription,
    siteName,
  }
}
