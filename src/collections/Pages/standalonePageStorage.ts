import { randomUUID } from 'node:crypto'
import type { MongooseAdapter } from '@payloadcms/db-mongodb'
import { transform } from '@payloadcms/db-mongodb/internal'
import {
  APIError,
  buildVersionCollectionFields,
  deepCopyObjectSimple,
  ValidationError,
  type CreateVersionArgs,
  type PayloadRequest,
  type Where,
} from 'payload'

import {
  enableStandalonePageStorage,
  pageHistory,
  pageRevision,
  pageWriteConflict,
  pendingPageWrites,
  usesStandalonePageStorage,
} from './pageRevisionState'

const versionView = 'profile_page_versions'
const stagedVersion = '__profilePageVersion'

type PageHead = {
  [pageHistory]?: string[]
  [pageRevision]?: string
}

function historyWhere(where?: Where): Where {
  // MongoDB views support countDocuments, not estimatedDocumentCount.
  return { and: [{ id: { exists: true } }, where ?? {}] }
}

function withoutPageHead(data: Record<string, unknown>) {
  const {
    id: _id,
    _id: _mongoID,
    __v: _mongoVersion,
    [pageHistory]: _history,
    [pageRevision]: _revision,
    ...content
  } = data
  return content
}

export async function openStandalonePageStorage(db: MongooseAdapter) {
  if (usesStandalonePageStorage(db)) return
  const connection = db.connection.db
  if (!connection) throw new Error('The MongoDB connection is unavailable.')

  const [existingView] = await connection.listCollections({ name: versionView }).toArray()
  // Keep using the authoritative page head if this database later moves to a replica set.
  if (!existingView && db.connection.getClient().options.replicaSet) return

  const pages = db.collections.pages
  const versions = db.versions.pages
  const pipeline = [
    {
      $lookup: {
        from: pages.collection.name,
        localField: 'parent',
        foreignField: '_id',
        pipeline: [{ $project: { [pageHistory]: 1, [pageRevision]: 1 } }],
        as: 'profilePage',
      },
    },
    { $unwind: '$profilePage' },
    {
      $set: {
        profileHistory: { $ifNull: [`$profilePage.${pageHistory}`, []] },
        profileManaged: { $ne: [{ $ifNull: [`$profilePage.${pageRevision}`, null] }, null] },
        profileVersionID: { $toString: '$_id' },
      },
    },
    {
      $match: {
        $expr: {
          $cond: [
            '$profileManaged',
            { $in: ['$profileVersionID', '$profileHistory'] },
            { $ne: [{ $ifNull: [`$${stagedVersion}`, false] }, true] },
          ],
        },
      },
    },
    {
      $set: {
        latest: {
          $cond: [
            '$profileManaged',
            { $eq: ['$profileVersionID', { $arrayElemAt: ['$profileHistory', 0] }] },
            '$latest',
          ],
        },
        [`version.${pageRevision}`]: `$profilePage.${pageRevision}`,
      },
    },
    {
      $unset: [
        'profilePage',
        'profileHistory',
        'profileManaged',
        'profileVersionID',
        stagedVersion,
      ],
    },
  ]

  if (!existingView) {
    try {
      await connection.createCollection(versionView, { pipeline, viewOn: versions.collection.name })
    } catch (error) {
      if (!(error instanceof Error && 'code' in error && error.code === 48)) throw error
    }
  }
  const [viewInfo] = await connection
    .listCollections({ name: versionView }, { nameOnly: false })
    .toArray()
  if (viewInfo?.type !== 'view' || viewInfo.options?.viewOn !== versions.collection.name) {
    throw new Error(`MongoDB collection ${versionView} is reserved for Profile page versions.`)
  }

  const readSchema = versions.schema.clone()
  readSchema.set('autoCreate', false)
  readSchema.set('autoIndex', false)
  readSchema.set('read', 'primary')
  const readModel = db.connection.model<typeof versions>(versionView, readSchema, versionView)
  const readAdapter = { ...db, versions: { ...db.versions, pages: readModel } }
  const nativeCreate = db.create.bind(db)
  const nativeCreateVersion = db.createVersion.bind(db)
  const nativeCountVersions = db.countVersions.bind(db)
  const nativeDelete = db.deleteOne.bind(db)
  const nativeDeleteVersions = db.deleteVersions.bind(db)
  const nativeFindVersions = db.findVersions.bind(db)
  const nativeQueryDrafts = db.queryDrafts.bind(db)
  const nativeUpdate = db.updateOne.bind(db)
  const nativeUpdateVersion = db.updateVersion.bind(db)

  const readVersions = db.findVersions.bind(readAdapter)
  const countVersions = db.countVersions.bind(readAdapter)
  const queryDrafts = db.queryDrafts.bind(readAdapter)
  const collection = db.payload.collections.pages.config
  const versionFields = buildVersionCollectionFields(db.payload.config, collection)
  const maxVersions = collection.versions?.maxPerDoc ?? 50

  async function sessionOptions(req?: Partial<PayloadRequest>) {
    const transaction = await req?.transactionID
    const session = transaction == null ? undefined : db.sessions[transaction]
    return { session: session?.inTransaction() ? session : undefined }
  }

  async function writeOptions(req?: Partial<PayloadRequest>) {
    const { session } = await sessionOptions(req)
    return session ? { session } : { writeConcern: { j: true, w: 1 } }
  }

  async function stageVersion(
    args: CreateVersionArgs,
    modifiers?: Record<string, Record<string, unknown>>,
  ) {
    const data = {
      autosave: args.autosave,
      createdAt: args.createdAt,
      latest: false,
      parent: args.parent,
      updatedAt: args.updatedAt,
      version: deepCopyObjectSimple(withoutPageHead(args.versionData)),
    }
    transform({ adapter: db, data, fields: versionFields, operation: 'write' })
    const doc = new versions(data)
    await doc.validate()
    const raw = doc.toObject()
    const options = await writeOptions(args.req)
    await versions.collection.insertOne({ ...raw, [stagedVersion]: true }, options)
    if (modifiers && Object.keys(modifiers).length > 0) {
      const versionUpdate = Object.fromEntries(
        Object.entries(modifiers).map(([operator, fields]) => [
          operator,
          Object.fromEntries(
            Object.entries(fields).map(([path, value]) => [`version.${path}`, value]),
          ),
        ]),
      )
      // The same MongoDB modifiers used by Payload run against the invisible version first.
      const updated = await versions
        .findByIdAndUpdate(raw._id, versionUpdate, { ...options, new: true })
        .lean()
      if (!updated) throw new Error('The staged page version is unavailable.')
      return updated
    }
    return raw
  }

  async function pruneVersionIDs(ids: string[], req?: Partial<PayloadRequest>) {
    if (ids.length === 0) return
    try {
      await versions.deleteMany({ _id: { $in: ids } }, await writeOptions(req))
    } catch (err) {
      db.payload.logger.error({ err, msg: 'Could not remove retired page versions.' })
    }
  }

  db.findVersions = async (args) => {
    if (args.collection !== 'pages') return nativeFindVersions(args)
    const parent = args.where?.parent
    if (
      parent &&
      !Array.isArray(parent) &&
      Object.keys(args.where ?? {}).length === 1 &&
      args.limit === 1 &&
      args.page == null &&
      args.pagination === false &&
      args.sort === '-updatedAt' &&
      pendingPageWrites(args.req)?.has(String(parent.equals))
    ) {
      // Payload's autosave/unpublish first looks for a version to overwrite. Return no
      // candidate here so saveVersion creates an immutable version and propagates CAS errors.
      return readVersions({ ...args, where: { id: { exists: false } } })
    }
    return readVersions({ ...args, where: historyWhere(args.where) })
  }
  db.countVersions = (args) =>
    args.collection === 'pages'
      ? countVersions({ ...args, where: historyWhere(args.where) })
      : nativeCountVersions(args)
  db.queryDrafts = (args) =>
    args.collection === 'pages' ? queryDrafts(args) : nativeQueryDrafts(args)

  db.create = async (args) => {
    if (args.collection !== 'pages') return nativeCreate(args)
    const id = args.customID ?? String(new pages()._id)
    const now = new Date().toISOString()
    const page = { createdAt: now, updatedAt: now, ...withoutPageHead(args.data) }
    const version = await stageVersion({
      autosave: false,
      collectionSlug: 'pages',
      createdAt: now,
      parent: id,
      req: args.req,
      updatedAt: now,
      versionData: page,
    })
    return nativeCreate({
      ...args,
      customID: id,
      data: { ...page, [pageHistory]: [String(version._id)], [pageRevision]: randomUUID() },
    })
  }

  db.updateOne = async (args) => {
    if (args.collection !== 'pages') return nativeUpdate(args)
    const write = pendingPageWrites(args.req)?.get(String(args.id))
    if (!write) throw new APIError('Page updates must use a Payload page operation.', 500)

    // Payload calls updateOne before saveVersion on publishes and published restores.
    // Defer the live write until the version is staged and both can commit via one CAS.
    const current = await pages
      .findById(args.id, {}, await sessionOptions(args.req))
      .read('primary')
      .lean<(PageHead & Record<string, unknown>) | null>()
    if (!current || (current[pageRevision] ?? null) !== write.baseRevision) {
      throw pageWriteConflict(409)
    }
    transform({ adapter: db, data: current, fields: collection.fields, operation: 'read' })
    const updated = deepCopyObjectSimple(withoutPageHead(args.data))
    const modifiers = { $inc: {}, $push: {}, $addToSet: {}, $pull: {} }
    transform({
      adapter: db,
      data: updated,
      fields: collection.fields,
      operation: 'write',
      ...modifiers,
    })
    transform({ adapter: db, data: updated, fields: collection.fields, operation: 'read' })
    const data = { ...withoutPageHead(current), ...withoutPageHead(updated) }
    write.publication = Object.fromEntries(
      Object.entries(modifiers).filter(([, fields]) => Object.keys(fields).length > 0),
    )
    return { ...data, id: args.id }
  }

  db.createVersion = async (args) => {
    if (args.collectionSlug !== 'pages') return nativeCreateVersion(args)
    // The Payload create operation calls saveVersion again after inserting the parent.
    if (args.returning === false) return null as never

    const id = String(args.parent)
    const writes = pendingPageWrites(args.req)
    const write = writes?.get(id)
    if (!write) throw new APIError('Page versions must use a Payload page operation.', 500)
    const options = await writeOptions(args.req)
    const readOptions = await sessionOptions(args.req)
    const head = await pages
      .findById(id, { [pageHistory]: 1, [pageRevision]: 1 }, readOptions)
      .read('primary')
      .lean<PageHead | null>()
    if (!head || (head[pageRevision] ?? null) !== write.baseRevision) throw pageWriteConflict(409)

    const raw = await stageVersion(args, write.publication)
    const versionID = String(raw._id)
    const legacyHistory = head[pageRevision]
      ? []
      : await versions
          .find({ parent: id, [stagedVersion]: { $ne: true } })
          .sort({ latest: -1, updatedAt: -1, _id: -1 })
          .limit(maxVersions)
          .select('_id')
          .setOptions(readOptions)
          .read('primary')
          .lean()
    const previous = head[pageRevision]
      ? (head[pageHistory] ?? [])
      : legacyHistory.map((version) => String(version._id))
    const current =
      previous[0] && args.autosave
        ? await versions
            .findById(previous[0], { autosave: 1 }, readOptions)
            .read('primary')
            .lean<{ autosave?: boolean } | null>()
        : null
    const history = [versionID, ...(current?.autosave ? previous.slice(1) : previous)].slice(
      0,
      maxVersions,
    )

    const published = write.publication ? raw.version : {}
    const result = await pages
      .updateOne(
        { _id: id, [pageRevision]: write.baseRevision },
        { $set: { ...published, [pageHistory]: history, [pageRevision]: write.revision } },
        { ...options, timestamps: false },
      )
      .catch(async (error: unknown) => {
        if (!(error instanceof Error && 'code' in error && error.code === 11000)) throw error
        await pruneVersionIDs([versionID], args.req)
        const fields = 'keyValue' in error && typeof error.keyValue === 'object' && error.keyValue
        const [path = ''] = fields ? Object.keys(fields) : []
        throw new ValidationError(
          {
            collection: 'pages',
            errors: [
              { path, message: args.req?.t?.('error:valueMustBeUnique') ?? 'Value must be unique' },
            ],
          },
          args.req?.t,
        )
      })
    if (result.matchedCount !== 1) {
      await pruneVersionIDs([versionID], args.req)
      throw pageWriteConflict(409)
    }

    writes?.delete(id)
    await pruneVersionIDs(
      previous.filter((version) => !history.includes(version)),
      args.req,
    )
    transform({ adapter: db, data: raw, fields: versionFields, operation: 'read' })
    return raw
  }

  db.updateVersion = (args) => {
    if (args.collection === 'pages') {
      throw new APIError('Page versions are immutable.', 500)
    }
    return nativeUpdateVersion(args)
  }
  db.deleteVersions = (args) => {
    // Page history is retired by ID after its parent no longer references it.
    if (args.collection === 'pages') return Promise.resolve()
    return nativeDeleteVersions(args)
  }
  db.deleteOne = async (args) => {
    const doc = await nativeDelete(args)
    if (args.collection === 'pages' && doc?.id) {
      try {
        await versions.deleteMany({ parent: doc.id }, await writeOptions(args.req))
      } catch (err) {
        db.payload.logger.error({ err, msg: 'Could not remove versions for a deleted page.' })
      }
    }
    return doc
  }

  enableStandalonePageStorage(db)
}
