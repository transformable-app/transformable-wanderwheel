import type { CollectionAfterChangeHook } from 'payload'

import { mergeIgnoredUrlsFromResults } from '@/lib/seo/linkCheckIgnores'

const getCheckID = (check: unknown): string | undefined => {
  if (typeof check === 'string') return check
  if (check && typeof check === 'object' && 'id' in check && typeof check.id === 'string') {
    return check.id
  }

  return undefined
}

export const syncIgnoredUrlsFromRun: CollectionAfterChangeHook = async ({
  context,
  data,
  doc,
  operation,
  previousDoc,
  req,
}) => {
  if (context?.skipIgnoredSync) return doc
  if (operation !== 'update') return doc

  const runID = doc?.id ?? data?.id
  const checkID = getCheckID(doc?.check ?? data?.check ?? previousDoc?.check)

  if (!checkID || !runID) return doc

  try {
    const submittedResults = Array.isArray(data?.results) ? data.results : undefined

    const run = submittedResults
      ? { results: submittedResults }
      : await req.payload.findByID({
          collection: 'link-check-runs',
          id: runID,
          depth: 0,
          overrideAccess: true,
          req,
        })

    if (!Array.isArray(run.results)) return doc

    const check = await req.payload.findByID({
      collection: 'link-checks',
      id: checkID,
      depth: 0,
      overrideAccess: true,
      req,
    })

    const ignoredUrls = mergeIgnoredUrlsFromResults({
      currentIgnoredUrls: check.ignoredUrls,
      results: run.results,
    })

    await req.payload.update({
      collection: 'link-checks',
      id: checkID,
      context: { skipIgnoredSync: true },
      data: { ignoredUrls },
      overrideAccess: true,
      req,
    })
  } catch (error) {
    req.payload.logger.error({
      err: error,
      msg: 'Failed to sync ignored URLs from link check run',
    })
  }

  return doc
}
