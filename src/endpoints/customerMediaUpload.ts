import path from 'node:path'
import {
  addDataAndFileToRequest,
  APIError,
  type CollectionBeforeChangeHook,
  type CollectionBeforeOperationHook,
  type Endpoint,
  type PayloadRequest,
} from 'payload'

import { userHasCustomerRole } from '@/access/contentManagerRestrictions'
import { startJournalVideoProcessing } from '@/jobs/processJournalVideos'
import {
  CUSTOMER_MAX_VIDEO_BYTES,
  MEDIA_UPGRADE_MESSAGE,
  VIDEO_SIZE_MESSAGE,
} from '@/lib/wanderwheel/mediaLimits'
import { canUploadJournalMedia, type UserEntitlements } from '@/lib/wanderwheel/pricing'
import { inspectCustomerVideo } from '@/utilities/customerVideo'
import { checkCustomerUpload, type CustomerUploadKind } from '@/utilities/mediaUploadValidation'

type UploadFile = NonNullable<PayloadRequest['file']>
type Prepared = {
  kind: CustomerUploadKind
  video?: Awaited<ReturnType<typeof inspectCustomerVideo>>
}

// Room for multipart boundaries and form fields around the largest file.
const MAX_REQUEST_BYTES = CUSTOMER_MAX_VIDEO_BYTES + 1024 * 1024
const prepared = new WeakMap<Buffer, Prepared>()

export const isPreparedCustomerUpload = (file?: UploadFile | null) =>
  Boolean(file?.data && prepared.has(file.data))

export async function customerCanUpload(req: PayloadRequest) {
  const user = req.user as
    | (NonNullable<PayloadRequest['user']> & {
        roleNames?: string[] | null
        entitlements?: UserEntitlements | null
      })
    | null
  if (!user) return false
  // Callers have already identified a Customer, possibly through the roles relationship.
  const customerRoles = (roles?: string[] | null) => [...(roles ?? []), 'Customer']
  if (!req.payload?.findByID || !user.id)
    return canUploadJournalMedia({
      roleNames: customerRoles(user.roleNames),
      entitlements: user.entitlements,
    })
  // Read the stored grant so purchases and cancellations apply immediately.
  const doc = await req.payload.findByID({
    collection: 'users',
    id: user.id,
    depth: 0,
    disableErrors: true,
    overrideAccess: true,
    req,
  })
  if (!doc) return false
  return canUploadJournalMedia({
    roleNames: customerRoles(doc.roleNames ?? user.roleNames),
    entitlements: doc.entitlements as UserEntitlements | null | undefined,
  })
}

function uploadName(original: string | undefined, ext: string) {
  const base = path.basename(original || 'media')
  const stem =
    path
      .basename(base, path.extname(base))
      .replace(/[^\w-]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 80) || 'media'
  return `${stem}.${ext}`
}

async function prepareCustomerUpload(file: UploadFile): Promise<UploadFile> {
  if (isPreparedCustomerUpload(file)) return file
  if (!file?.data?.length)
    throw new APIError('No media was received. Select a photo or video again.', 400)
  const check = await checkCustomerUpload(file.data)
  if (!check.ok) throw new APIError(check.message, check.status)
  const video = check.kind === 'video' ? await inspectCustomerVideo(file.data) : undefined
  const { data } = file
  prepared.set(data, { kind: check.kind, video })
  return {
    data,
    mimetype: check.mime,
    name: uploadName(file.name, check.ext),
    size: data.length,
  }
}

async function readLimitedBody(req: PayloadRequest) {
  const declared = Number(req.headers.get('content-length') ?? 0)
  if (declared > MAX_REQUEST_BYTES) throw new APIError(VIDEO_SIZE_MESSAGE, 413)
  if (!req.body) return
  const reader = req.body.getReader()
  let received = 0
  let exceeded = false
  const body = new ReadableStream<Uint8Array>({
    async pull(controller) {
      const { done, value } = await reader.read()
      if (done) return controller.close()
      received += value.byteLength
      if (received > MAX_REQUEST_BYTES) {
        exceeded = true
        await reader.cancel().catch(() => {})
        return controller.error(new Error(VIDEO_SIZE_MESSAGE))
      }
      controller.enqueue(value)
    },
    cancel: (reason) => reader.cancel(reason),
  })
  Object.defineProperty(req, 'body', { value: body, configurable: true })
  try {
    await addDataAndFileToRequest(req)
  } catch (error) {
    if (exceeded) throw new APIError(VIDEO_SIZE_MESSAGE, 413)
    throw error
  }
  if (exceeded) throw new APIError(VIDEO_SIZE_MESSAGE, 413)
}

const handleUpload: Endpoint['handler'] = async (req) => {
  const endpoints = req.payload.collections.media.config.endpoints || []
  const builtin = endpoints.find(
    (endpoint) =>
      endpoint.method === 'post' && endpoint.path === '/' && endpoint.handler !== handleUpload,
  )
  if (!builtin) throw new APIError('Media uploads are unavailable.', 503, null, true)
  if (req.user && !userHasCustomerRole(req.user)) return builtin.handler(req)

  // Reject before buffering the body; the shared Payload limit is sized for CMS uploads.
  if (!req.user) throw new APIError('Sign in again to upload media.', 401)
  if (!(await customerCanUpload(req))) throw new APIError(MEDIA_UPGRADE_MESSAGE, 402)
  if (!req.headers.get('content-type')?.toLowerCase().startsWith('multipart/form-data'))
    throw new APIError('No media was received. Select a photo or video again.', 400)

  await readLimitedBody(req)
  const file = await prepareCustomerUpload(req.file as UploadFile)
  const alt = typeof req.data?.alt === 'string' ? req.data.alt.slice(0, 500) : undefined
  req.query = {}
  const doc = await req.payload.create({
    collection: 'media',
    data: { alt },
    file,
    depth: 0,
    overrideAccess: false,
    req,
  })
  if (doc.processingStatus === 'pending') startJournalVideoProcessing(req.payload)
  return Response.json({ doc, message: 'Media successfully created.' }, { status: 201 })
}

export const customerMediaUploadEndpoint: Endpoint = {
  path: '/',
  method: 'post',
  handler: handleUpload,
}

// Covers customer uploads that do not arrive through POST /api/media.
export const prepareCustomerMedia: CollectionBeforeOperationHook = async ({
  args,
  operation,
  overrideAccess,
  req,
}) => {
  if (operation !== 'create' || overrideAccess || !req.user || !userHasCustomerRole(req.user))
    return args
  if (!req.file?.data?.length || isPreparedCustomerUpload(req.file)) return args
  if (!(await customerCanUpload(req))) return args
  const check = await checkCustomerUpload(req.file.data)
  if (check.ok) req.file = await prepareCustomerUpload(req.file)
  return args
}

export const recordMediaDetails: CollectionBeforeChangeHook = async ({
  data,
  operation,
  originalDoc,
  req,
}) => {
  if (!data) return data
  const details = operation === 'create' && req.file?.data ? prepared.get(req.file.data) : undefined
  const mime = String(data.mimeType ?? originalDoc?.mimeType ?? '')
  const next = { ...data }
  next.mediaKind =
    details?.kind ??
    (mime.startsWith('video/') ? 'video' : mime.startsWith('image/') ? 'image' : null)

  if (operation === 'create') {
    next.uploadedBy = req.user?.collection === 'users' ? req.user.id : (data.uploadedBy ?? null)
    next.durationSeconds = details?.video?.seconds ?? data.durationSeconds ?? null
  }
  if (
    operation === 'update' &&
    originalDoc?.processingStatus &&
    data.filename &&
    data.filename !== originalDoc.filename
  ) {
    // Staff replaced the file, so abandon background processing of the old one.
    Object.assign(next, {
      processingStatus: null,
      processingClaim: null,
      processingError: null,
      processingRetryAt: null,
      durationSeconds: null,
    })
  }
  if (details?.video) {
    Object.assign(next, {
      width: details.video.width,
      height: details.video.height,
      processingStatus: 'pending',
      processingAttempts: 0,
      processingRetryAt: new Date().toISOString(),
    })
  }
  return next
}
