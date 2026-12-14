import type { CollectionBeforeValidateHook } from 'payload'

import { lowercaseRedirectLink, normalizeRedirectSource } from '@/utilities/redirectCSV'

export const normalizeRedirectLinks: CollectionBeforeValidateHook = ({ data }) => {
  if (!data) return data
  if (typeof data.from === 'string') data.from = normalizeRedirectSource(data.from)
  if (typeof data.to?.url === 'string') data.to.url = lowercaseRedirectLink(data.to.url)
  return data
}
