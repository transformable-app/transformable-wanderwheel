import { BeforeSync, DocToSync } from '@payloadcms/plugin-search/types'

export const beforeSyncWithSearch: BeforeSync = async ({ req: _req, originalDoc, searchDoc }) => {
  const { slug, title, meta } = originalDoc

  const docTitle = title || 'Untitled'
  const imageToUse = meta?.image

  const modifiedDoc: DocToSync = {
    ...searchDoc,
    slug,
    title: docTitle,
    meta: {
      ...meta,
      title: meta?.title || docTitle,
      image: imageToUse?.id || imageToUse || meta?.image,
      description: meta?.description,
    },
  }

  return modifiedDoc
}
