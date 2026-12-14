import type { CollectionAfterDeleteHook } from 'payload'

export const cleanupSeoRunChildren: CollectionAfterDeleteHook = async ({ doc, req }) => {
  for (const collection of ['seo-report-results', 'seo-opportunities'] as const) {
    const children = await req.payload.find({
      collection,
      depth: 0,
      limit: 10000,
      pagination: false,
      overrideAccess: true,
      req,
      where: { run: { equals: doc.id } },
    })
    for (const child of children.docs) {
      await req.payload.delete({ collection, id: child.id, overrideAccess: true, req })
    }
  }
  return doc
}
