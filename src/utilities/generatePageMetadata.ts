import type { Metadata } from 'next'

import { getSiteMetadata } from './getSiteMetadata'
import { mergeOpenGraph } from './mergeOpenGraph'

type GeneratePageMetadataArgs = {
  description?: string | null
  path?: string
  title?: string | null
}

export const generatePageMetadata = async ({
  description,
  path,
  title,
}: GeneratePageMetadataArgs): Promise<Metadata> => {
  const { siteDescription, siteName } = await getSiteMetadata()

  const resolvedTitle = title?.trim() || siteName
  const resolvedDescription = description?.trim() || siteDescription

  return {
    description: resolvedDescription,
    openGraph: mergeOpenGraph({
      description: resolvedDescription,
      siteName,
      title: resolvedTitle,
      url: path,
    }),
    title: resolvedTitle,
  }
}
