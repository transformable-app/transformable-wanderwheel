import type React from 'react'

import { getCachedRedirects, getRedirectDocument } from '@/utilities/getRedirects'
import { notFound, redirect } from 'next/navigation'
import { normalizeRedirectTarget, normalizeRedirectSource } from '@/utilities/redirectCSV'

type Props = {
  disableNotFound?: boolean
  url: string
}

/* This component helps us with SSR based dynamic redirects */
export const PayloadRedirects: React.FC<Props> = async ({ disableNotFound, url }) => {
  const redirects = await getCachedRedirects()()

  let source: string
  try {
    source = normalizeRedirectSource(url)
  } catch {
    if (disableNotFound) return null
    notFound()
  }
  const redirectItem = redirects.find((redirect) => {
    try {
      return normalizeRedirectSource(redirect.from) === source
    } catch {
      return false
    }
  })

  if (redirectItem) {
    let target: string | undefined
    // Respect the selected destination type: Payload can retain the hidden URL
    // when an editor switches from a custom URL to a document reference.
    if (redirectItem.to?.type !== 'reference' && redirectItem.to?.url) {
      try {
        target = normalizeRedirectTarget(redirectItem.to.url)
      } catch {
        // Invalid legacy destinations should fall through to the normal page/404.
      }
    } else if (redirectItem.to?.type === 'reference') {
      const reference = redirectItem.to.reference
      const collection = reference?.relationTo
      if (reference?.value && (collection === 'pages' || collection === 'posts')) {
        const document =
          typeof reference.value === 'string'
            ? await getRedirectDocument(collection, reference.value)
            : reference.value
        if (document?.slug) {
          target = normalizeRedirectTarget(
            `${collection === 'pages' ? '' : '/posts'}/${document.slug}`,
          )
        }
      }
    }
    if (target && target !== source) redirect(target)
  }

  if (disableNotFound) return null

  notFound()
}
