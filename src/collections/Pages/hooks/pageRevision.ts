import { createHash, randomUUID } from 'node:crypto'
import {
  APIError,
  commitTransaction,
  type CollectionAfterErrorHook,
  type CollectionAfterOperationHook,
  type CollectionBeforeChangeHook,
  type CollectionBeforeOperationHook,
  type PayloadRequest,
} from 'payload'

import {
  pageHistory,
  pageRevision,
  pageWriteConflict,
  pinPageRevision,
  pinnedPageRevision,
  preparePageWrite,
  usesStandalonePageStorage,
} from '../pageRevisionState'

// Keep the marker on the parent MongoDB document, outside Payload's content and version fields.
const revisionField = '__profilePageRevision'
const draftReads = new WeakSet<PayloadRequest>()
const standaloneReads = new WeakMap<PayloadRequest, string | null>()
const updatedRevisions = new WeakMap<PayloadRequest, string>()
type PageRevision = { [revisionField]?: string }

function revisionETag(id: string, revision?: string | null, standalone = false) {
  const hash = createHash('sha256')
    .update(`${id.toLowerCase()}:${standalone ? 'standalone:' : ''}${revision ?? 'initial'}`)
    .digest('hex')
  return `"profile-draft-${hash}"`
}

async function readStandaloneRevision(req: PayloadRequest, id: string) {
  const parent = await req.payload.db.collections.pages
    .findById(id, { [pageRevision]: 1 }, { session: await getSession(req) })
    .read('primary')
    .lean<{ [pageRevision]?: string } | null>()
  return parent?.[pageRevision] ?? null
}

async function getSession(req: PayloadRequest) {
  const transactionID = await req.transactionID
  if (transactionID == null) return undefined
  const session = req.payload.db.sessions[transactionID]
  return session?.inTransaction() ? session : undefined
}

function setRevisionHeader(req: PayloadRequest, etag: string) {
  req.responseHeaders ??= new Headers()
  req.responseHeaders.set('ETag', etag)
  req.responseHeaders.set('Cache-Control', 'private, no-store')
}

function conditionalTag(req: PayloadRequest, id: string) {
  const routeID = req.routeParams?.id
  if (
    req.payloadAPI === 'REST' &&
    req.method === 'PATCH' &&
    typeof routeID === 'string' &&
    routeID.toLowerCase() === id.toLowerCase()
  ) {
    return req.headers.get('If-Match')
  }
  return null
}

export const beginPageRevisionRead: CollectionBeforeOperationHook<'pages'> = async ({
  args,
  operation,
  req,
}) => {
  const standalone = usesStandalonePageStorage(req.payload.db)
  if (standalone && 'id' in args && typeof args.id === 'string' && /^[a-f\d]{24}$/i.test(args.id)) {
    if (operation === 'update') {
      pinPageRevision(req, args.id, await readStandaloneRevision(req, args.id))
    }
    if (operation === 'restoreVersion') {
      const version = await req.payload.db.versions.pages
        .findById(args.id, { parent: 1 }, { session: await getSession(req) })
        .lean<{ parent: unknown } | null>()
      if (version?.parent) {
        const id = String(version.parent)
        pinPageRevision(req, id, await readStandaloneRevision(req, id))
      }
    }
  }
  if (
    operation !== 'read' ||
    req.payloadAPI !== 'REST' ||
    req.method !== 'GET' ||
    !req.user ||
    !('id' in args && args.id === req.routeParams?.id) ||
    !('draft' in args && args.draft && args.depth === 0 && !args.data && !args.select)
  ) {
    return
  }

  req.responseHeaders ??= new Headers()
  req.responseHeaders.set('Cache-Control', 'private, no-store')
  if (standalone) {
    const id = String(args.id)
    if (/^[a-f\d]{24}$/i.test(id)) {
      standaloneReads.set(req, await readStandaloneRevision(req, id))
    }
    return
  }
  if (!req.payload.db.transactionOptions || req.transactionID) return

  // The draft and its parent marker must come from the same database snapshot.
  const id = await req.payload.db.beginTransaction({
    readConcern: { level: 'snapshot' },
    readPreference: 'primary',
  })
  if (id != null) {
    req.transactionID = id
    draftReads.add(req)
  }
}

export const advancePageRevision: CollectionBeforeChangeHook = async ({
  data,
  operation,
  originalDoc,
  req,
}) => {
  delete data[pageRevision]
  delete data[pageHistory]
  if (operation !== 'update' || typeof originalDoc?.id !== 'string') return
  const id = originalDoc.id
  const expected = conditionalTag(req, id)
  if (usesStandalonePageStorage(req.payload.db)) {
    const baseRevision = originalDoc[pageRevision] ?? null
    if (expected !== null && expected !== revisionETag(id, baseRevision, true)) {
      throw pageWriteConflict(412)
    }
    const pinned = pinnedPageRevision(req, id)
    if (pinned !== undefined && pinned !== baseRevision) throw pageWriteConflict(409)
    const revision = randomUUID()
    preparePageWrite(req, id, { baseRevision, revision })
    if (expected !== null) updatedRevisions.set(req, revisionETag(id, revision, true))
    return
  }
  const session = await getSession(req)
  if (!session) {
    if (expected !== null || req.payload.db.transactionOptions) {
      throw new APIError('Page revision checks require MongoDB transactions.', 503, null, true)
    }
    return
  }

  // Draft saves and restores can write only to the versions collection. Make every page
  // update write the parent too, so overlapping transactions must contend on the same row.
  const revision = randomUUID()
  const previous = await req.payload.db.collections.pages
    .findOneAndUpdate(
      { _id: id },
      { $set: { [revisionField]: revision } },
      {
        projection: { [revisionField]: 1 },
        returnDocument: 'before',
        session,
        strict: false,
        timestamps: false,
      },
    )
    .lean<PageRevision | null>()

  if (!previous || (expected !== null && expected !== revisionETag(id, previous[revisionField]))) {
    throw new APIError('The page revision changed. Read the current draft before retrying.', 412)
  }
  if (expected !== null) updatedRevisions.set(req, revisionETag(id, revision))
}

export const sendPageRevision: CollectionAfterOperationHook<'pages'> = async ({
  args,
  operation,
  req,
  result,
}) => {
  if (operation === 'findByID' && args.id === req.routeParams?.id && standaloneReads.has(req)) {
    const id = String(args.id)
    const revision = await readStandaloneRevision(req, id)
    if (revision !== standaloneReads.get(req)) throw pageWriteConflict(409)
    standaloneReads.delete(req)
    setRevisionHeader(req, revisionETag(id, revision, true))
  }
  if (operation === 'findByID' && draftReads.has(req) && args.id === req.routeParams?.id) {
    const session = await getSession(req)
    if (!session) throw new APIError('The page revision snapshot is unavailable.', 503, null, true)
    const parent = await req.payload.db.collections.pages
      .findById(args.id, { [revisionField]: 1 }, { session })
      .lean<PageRevision | null>()
    await commitTransaction(req)
    draftReads.delete(req)
    // Pages use MongoDB ObjectIds. A missing parent has no revision to give the caller.
    if (parent) setRevisionHeader(req, revisionETag(String(args.id), parent[revisionField]))
  }

  if (operation === 'updateByID') {
    const etag = updatedRevisions.get(req)
    if (etag) setRevisionHeader(req, etag)
  }
  return result
}

export const handlePageRevisionError: CollectionAfterErrorHook = ({ error, req }) => {
  if (updatedRevisions.has(req)) req.responseHeaders?.delete('ETag')
  const isWriteConflict =
    ('code' in error && error.code === 112) ||
    ('hasErrorLabel' in error &&
      typeof error.hasErrorLabel === 'function' &&
      error.hasErrorLabel('TransientTransactionError'))
  if (
    isWriteConflict &&
    typeof req.routeParams?.id === 'string' &&
    conditionalTag(req, req.routeParams.id) !== null
  ) {
    return {
      status: 409,
      response: {
        errors: [
          { message: 'The page update conflicted. Read the current draft before retrying.' },
        ],
      },
    }
  }
}
