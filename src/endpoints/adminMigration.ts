import {adminOnly} from '@/access/adminOnly'
import type { CollectionSlug, Endpoint, File as PayloadFile, PayloadRequest } from 'payload'
import { promises as fs } from 'fs'
import path from 'path'
import type { Redirect } from '@/payload-types'
import { getServerSideURL } from '@/utilities/getURL'
import {
  lowercaseRedirectLink,
  normalizeRedirectSource,
  parseRedirectCSV,
  redirectsToCSV,
} from '@/utilities/redirectCSV'

type ExportPayload = {
  collection: string
  exportedAt: string
  docs: unknown[]
  totalDocs: number
  mediaMigration?: {
    missingFiles: string[]
    totalFiles: number
  }
}

type ImportJsonPayload = {
  docs?: unknown[]
}

type TarEntry = {
  data: Buffer
  name: string
  type?: '0' | '5'
}

const MEDIA_COLLECTION_SLUG = 'media'
const MEDIA_EXPORT_MANIFEST_FILENAME = 'media-export.json'
const MEDIA_EXPORT_FILES_DIRNAME = 'media'
const MEDIA_STATIC_DIR = path.resolve(process.cwd(), 'public/media')
const TAR_BLOCK_SIZE = 512

type XmlPostCandidate = {
  title: string
  slug?: string
  content: string
  publishedAt?: string
  status?: string
  categories: string[]
  imageURL?: string
}

const stripWrappingTag = (value: string): string => {
  if (value.startsWith('<![CDATA[') && value.endsWith(']]>')) {
    return value.slice(9, -3)
  }
  return value
}

const decodeXmlEntities = (value: string): string => {
  return value
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&')
}

const normalizeText = (value: string): string => decodeXmlEntities(stripWrappingTag(value).trim())

const escapeTagNameForRegex = (tagName: string): string => tagName.replace(':', '\\:')

const getFirstTagValue = (item: string, tagNames: string[]): string | undefined => {
  for (const tagName of tagNames) {
    const escaped = escapeTagNameForRegex(tagName)
    const regex = new RegExp(`<${escaped}>([\\s\\S]*?)<\\/${escaped}>`, 'i')
    const match = item.match(regex)
    if (match?.[1]) return normalizeText(match[1])
  }

  return undefined
}

const toLexicalFromHtml = (html: string): Record<string, unknown> => {
  const text = html
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()

  return {
    root: {
      children: [
        {
          type: 'paragraph',
          children: text.length > 0 ? [{ type: 'text', text, version: 1 }] : [],
          direction: null,
          format: '',
          indent: 0,
          textFormat: 0,
          textStyle: '',
          version: 1,
        },
      ],
      direction: null,
      format: '',
      indent: 0,
      type: 'root',
      version: 1,
    },
  }
}

const parseItemCategories = (item: string): string[] => {
  const categories = new Set<string>()
  const categoryRegex = /<category([^>]*)>([\s\S]*?)<\/category>/gi
  const matches = Array.from(item.matchAll(categoryRegex))

  for (const match of matches) {
    const attributes = match[1] ?? ''
    const rawValue = match[2] ?? ''
    const domainMatch = attributes.match(/domain=["']([^"']+)["']/i)
    const domain = domainMatch?.[1]?.toLowerCase()

    if (domain && domain !== 'category') continue

    const value = normalizeText(rawValue)
    if (value) categories.add(value)
  }

  return [...categories]
}

const getURLFromTagAttribute = (item: string, tagNames: string[]): string | undefined => {
  for (const tagName of tagNames) {
    const escaped = escapeTagNameForRegex(tagName)
    const regex = new RegExp(`<${escaped}[^>]*\\burl=["']([^"']+)["'][^>]*>`, 'i')
    const match = item.match(regex)
    if (match?.[1]) return normalizeText(match[1])
  }

  return undefined
}

const extractFirstImageURLFromHTML = (html: string): string | undefined => {
  const match = html.match(/<img[^>]*\bsrc=["']([^"']+)["']/i)
  if (!match?.[1]) return undefined
  return normalizeText(match[1])
}

const isHTTPURL = (value: string | undefined): value is string =>
  Boolean(value && /^https?:\/\//i.test(value))

const parseRssItems = (xml: string): XmlPostCandidate[] => {
  const items = Array.from(xml.matchAll(/<item>([\s\S]*?)<\/item>/gi), (match) => match[1])

  return items
    .map((item): XmlPostCandidate | null => {
      const postType = getFirstTagValue(item, ['wp:post_type'])
      if (postType && postType !== 'post') return null

      const title = getFirstTagValue(item, ['title'])
      if (!title) return null

      const content =
        getFirstTagValue(item, ['content:encoded']) ?? getFirstTagValue(item, ['description']) ?? ''

      const slug = getFirstTagValue(item, ['wp:post_name'])
      const publishedAt = getFirstTagValue(item, ['wp:post_date_gmt', 'pubDate'])
      const status = getFirstTagValue(item, ['wp:status'])
      const categories = parseItemCategories(item)
      const imageURL =
        getURLFromTagAttribute(item, ['media:content', 'media:thumbnail', 'enclosure']) ||
        getFirstTagValue(item, ['wp:attachment_url']) ||
        extractFirstImageURLFromHTML(content)

      return {
        title,
        slug,
        content,
        publishedAt,
        status,
        categories,
        imageURL: isHTTPURL(imageURL) ? imageURL : undefined,
      }
    })
    .filter((post): post is XmlPostCandidate => Boolean(post))
}

const parseDocsFromUnknown = (value: unknown): unknown[] | null => {
  if (Array.isArray(value)) return value
  if (value && typeof value === 'object' && Array.isArray((value as ImportJsonPayload).docs)) {
    return (value as ImportJsonPayload).docs ?? null
  }

  return null
}

const requireAuthedUser = (req: PayloadRequest): Response | null => {
  if (adminOnly({req})) return null
  return Response.json({ error: 'Unauthorized' }, { status: 401 })
}

const requireCollection = (req: PayloadRequest, collection: string): Response | null => {
  if (collection in req.payload.collections) return null
  return Response.json({ error: `Unknown collection: ${collection}` }, { status: 400 })
}

const parseCollectionFromURL = (req: PayloadRequest): string | null => {
  const url = new URL(req.url ?? 'http://localhost')
  return url.searchParams.get('collection')
}

const parseBooleanQueryParam = (req: PayloadRequest, key: string): boolean => {
  const url = new URL(req.url ?? 'http://localhost')
  const value = url.searchParams.get(key)?.toLowerCase()
  return value === 'true' || value === '1' || value === 'yes'
}

const sanitizeArchivePath = (value: string): string => value.replace(/\\/g, '/').replace(/^\/+/, '')

const isSafeArchivePath = (value: string): boolean =>
  value.length > 0 && !value.split('/').some((segment) => segment === '..')

const readNullTerminatedString = (buffer: Buffer): string => {
  const end = buffer.indexOf(0)
  const slice = end === -1 ? buffer : buffer.subarray(0, end)
  return slice.toString('utf8').trim()
}

const writeTarString = (target: Buffer, start: number, length: number, value: string): void => {
  target.write(value.slice(0, length), start, length, 'utf8')
}

const writeTarOctal = (target: Buffer, start: number, length: number, value: number): void => {
  const octal = Math.max(0, value).toString(8)
  const padded = octal.padStart(length - 1, '0')
  const encoded = `${padded}\0`
  target.write(encoded.slice(-length), start, length, 'ascii')
}

const createTarHeader = ({
  mode = 0o644,
  mtime = Math.floor(Date.now() / 1000),
  name,
  size,
  type = '0',
}: {
  mode?: number
  mtime?: number
  name: string
  size: number
  type?: '0' | '5'
}): Buffer => {
  const header = Buffer.alloc(TAR_BLOCK_SIZE, 0)
  const normalizedName = sanitizeArchivePath(name)

  if (!isSafeArchivePath(normalizedName)) {
    throw new Error(`Unsafe tar entry path: ${name}`)
  }

  if (Buffer.byteLength(normalizedName) > 100) {
    throw new Error(`Tar entry path too long: ${name}`)
  }

  writeTarString(header, 0, 100, normalizedName)
  writeTarOctal(header, 100, 8, mode)
  writeTarOctal(header, 108, 8, 0)
  writeTarOctal(header, 116, 8, 0)
  writeTarOctal(header, 124, 12, size)
  writeTarOctal(header, 136, 12, mtime)
  writeTarString(header, 148, 8, '        ')
  writeTarString(header, 156, 1, type)
  writeTarString(header, 257, 6, 'ustar')
  writeTarString(header, 263, 2, '00')

  let checksum = 0
  for (const byte of header) checksum += byte
  writeTarOctal(header, 148, 8, checksum)

  return header
}

const createTarArchive = (entries: TarEntry[]): Buffer => {
  const chunks: Buffer[] = []

  for (const entry of entries) {
    const data = entry.type === '5' ? Buffer.alloc(0) : entry.data
    const header = createTarHeader({
      mode: entry.type === '5' ? 0o755 : 0o644,
      name: entry.name,
      size: data.length,
      type: entry.type ?? '0',
    })

    chunks.push(header)

    if (data.length > 0) {
      chunks.push(data)
      const remainder = data.length % TAR_BLOCK_SIZE
      if (remainder > 0) chunks.push(Buffer.alloc(TAR_BLOCK_SIZE - remainder, 0))
    }
  }

  chunks.push(Buffer.alloc(TAR_BLOCK_SIZE * 2, 0))
  return Buffer.concat(chunks)
}

const parseTarArchive = (archive: Buffer): TarEntry[] => {
  const entries: TarEntry[] = []
  let offset = 0

  while (offset + TAR_BLOCK_SIZE <= archive.length) {
    const header = archive.subarray(offset, offset + TAR_BLOCK_SIZE)
    offset += TAR_BLOCK_SIZE

    if (header.every((byte) => byte === 0)) break

    const name = readNullTerminatedString(header.subarray(0, 100))
    const prefix = readNullTerminatedString(header.subarray(345, 500))
    const fullName = prefix ? `${prefix}/${name}` : name
    const sizeValue = readNullTerminatedString(header.subarray(124, 136))
    const size = sizeValue ? Number.parseInt(sizeValue, 8) : 0
    const typeFlag = readNullTerminatedString(header.subarray(156, 157)) || '0'

    if (!Number.isFinite(size) || size < 0) {
      throw new Error(`Invalid tar entry size for ${fullName || 'unknown entry'}`)
    }

    if (!isSafeArchivePath(fullName)) {
      throw new Error(`Unsafe tar entry path: ${fullName}`)
    }

    const data = archive.subarray(offset, offset + size)
    entries.push({
      data: Buffer.from(data),
      name: fullName,
      type: typeFlag === '5' ? '5' : '0',
    })

    offset += Math.ceil(size / TAR_BLOCK_SIZE) * TAR_BLOCK_SIZE
  }

  return entries
}

const collectMediaFilenamesFromDoc = (doc: Record<string, unknown>): string[] => {
  const filenames = new Set<string>()

  const addFilename = (value: unknown): void => {
    if (typeof value === 'string' && value.trim()) filenames.add(value.trim())
  }

  addFilename(doc.filename)

  if (doc.sizes && typeof doc.sizes === 'object') {
    for (const size of Object.values(doc.sizes as Record<string, unknown>)) {
      if (size && typeof size === 'object') addFilename((size as { filename?: unknown }).filename)
    }
  }

  return [...filenames]
}

const readMediaFilesForExport = async (
  docs: Record<string, unknown>[],
): Promise<{ entries: TarEntry[]; missingFiles: string[]; totalFiles: number }> => {
  const filenames = new Set<string>()
  const missingFiles: string[] = []

  for (const doc of docs) {
    for (const filename of collectMediaFilenamesFromDoc(doc)) filenames.add(filename)
  }

  const entries: TarEntry[] = [
    { name: `${MEDIA_EXPORT_FILES_DIRNAME}/`, data: Buffer.alloc(0), type: '5' },
  ]

  for (const filename of [...filenames].sort((a, b) => a.localeCompare(b))) {
    const filePath = path.join(MEDIA_STATIC_DIR, filename)

    try {
      const data = await fs.readFile(filePath)
      entries.push({
        data,
        name: `${MEDIA_EXPORT_FILES_DIRNAME}/${filename}`,
      })
    } catch {
      missingFiles.push(filename)
    }
  }

  return {
    entries,
    missingFiles,
    totalFiles: filenames.size,
  }
}

const parseMediaMigrationFlagFromFormData = (formData: FormData): boolean => {
  const value = formData.get('includeMediaFiles')
  return typeof value === 'string' && ['true', '1', 'yes'].includes(value.toLowerCase())
}

const isMediaCollection = (collection: string): boolean => collection === MEDIA_COLLECTION_SLUG

const upsertMediaDocument = async ({
  doc,
  req,
}: {
  doc: Record<string, unknown>
  req: PayloadRequest
}): Promise<'created' | 'updated'> => {
  const { id, ...data } = doc
  const documentID = typeof id === 'string' || typeof id === 'number' ? id : null

  if (documentID === null) {
    throw new Error('Media manifest document is missing an id')
  }

  const existingDoc = await req.payload.db.findOne({
    collection: MEDIA_COLLECTION_SLUG,
    req,
    where: {
      id: {
        equals: documentID,
      },
    },
  })

  if (existingDoc) {
    await req.payload.db.updateOne({
      collection: MEDIA_COLLECTION_SLUG,
      data,
      id: documentID,
      req,
    })

    return 'updated'
  }

  await req.payload.db.create({
    collection: MEDIA_COLLECTION_SLUG,
    customID: documentID,
    data,
    req,
  })

  return 'created'
}

const getCollectionFieldNameSet = (req: PayloadRequest, slug: CollectionSlug): Set<string> => {
  const names = new Set<string>()
  const fields = req.payload.collections[slug]?.config?.fields ?? []

  const walk = (value: unknown): void => {
    if (!value) return

    if (Array.isArray(value)) {
      value.forEach(walk)
      return
    }

    if (typeof value !== 'object') return

    const candidate = value as {
      name?: unknown
      fields?: unknown[]
      tabs?: Array<{ fields?: unknown[] }>
    }

    if (typeof candidate.name === 'string') names.add(candidate.name)
    if (Array.isArray(candidate.fields)) walk(candidate.fields)
    if (Array.isArray(candidate.tabs)) {
      candidate.tabs.forEach((tab) => {
        if (Array.isArray(tab.fields)) walk(tab.fields)
      })
    }
  }

  walk(fields)
  return names
}

const fetchFileByURL = async (url: string): Promise<PayloadFile> => {
  const res = await fetch(url, { method: 'GET' })
  if (!res.ok) throw new Error(`Failed to fetch image URL (${res.status})`)

  const data = await res.arrayBuffer()
  const pathname = new URL(url).pathname
  const name = pathname.split('/').pop() || `imported-image-${Date.now()}.jpg`

  return {
    name,
    data: Buffer.from(data),
    mimetype: res.headers.get('content-type') || `image/${name.split('.').pop() || 'jpeg'}`,
    size: data.byteLength,
  }
}

const resolveCategoryIDs = async ({
  categories: _categories,
  cache: _cache,
  req: _req,
}: {
  categories: string[]
  cache: Map<string, string | null>
  req: PayloadRequest
}): Promise<string[]> => {
  return []
}

const resolveMediaIDFromURL = async ({
  mediaURL,
  cache,
  req,
}: {
  mediaURL: string | undefined
  cache: Map<string, string | null>
  req: PayloadRequest
}): Promise<string | null> => {
  if (!mediaURL || !('media' in req.payload.collections)) return null

  const cached = cache.get(mediaURL)
  if (cached !== undefined) return cached

  try {
    const file = await fetchFileByURL(mediaURL)
    const media = await req.payload.create({
      collection: 'media',
      data: {
        alt: `Imported image for ${file.name}`,
      },
      file,
      overrideAccess: false,
      req,
      user: req.user,
    })

    const mediaID = String(media.id)
    cache.set(mediaURL, mediaID)
    return mediaID
  } catch {
    cache.set(mediaURL, null)
    return null
  }
}

const exportEndpoint: Endpoint = {
  path: '/migration/export',
  method: 'get',
  handler: async (req) => {
    const unauthorized = requireAuthedUser(req)
    if (unauthorized) return unauthorized

    const collection = parseCollectionFromURL(req)
    if (!collection) {
      return Response.json({ error: 'Missing "collection" query param' }, { status: 400 })
    }

    const invalidCollection = requireCollection(req, collection)
    if (invalidCollection) return invalidCollection

    const slug = collection as CollectionSlug
    const includeMediaFiles = parseBooleanQueryParam(req, 'includeMediaFiles')
    const csvExport = new URL(req.url ?? 'http://localhost').searchParams.get('format') === 'csv'
    if (csvExport && collection !== 'redirects') {
      return Response.json({ error: 'CSV export is only supported for redirects' }, { status: 400 })
    }
    const limit = 100
    let page = 1
    let totalPages = 1
    const docs: unknown[] = []

    while (page <= totalPages) {
      const result = await req.payload.find({
        collection: slug,
        depth: csvExport ? 1 : 0,
        limit,
        page,
        overrideAccess: false,
        pagination: true,
        req,
        user: req.user,
      })

      docs.push(...result.docs)
      totalPages = result.totalPages
      page += 1
    }

    if (csvExport) {
      try {
        return new Response(redirectsToCSV(docs as Redirect[], getServerSideURL()), {
          headers: {
            'Content-Type': 'text/csv; charset=utf-8',
            'Content-Disposition': 'attachment; filename="redirects.csv"',
          },
        })
      } catch (error) {
        return Response.json(
          { error: error instanceof Error ? error.message : 'Unable to export redirects' },
          { status: 400 },
        )
      }
    }

    if (collection === 'redirects') {
      for (const doc of docs as Redirect[]) {
        doc.from = normalizeRedirectSource(doc.from)
        if (doc.to?.url) doc.to.url = lowercaseRedirectLink(doc.to.url)
      }
    }

    const payload: ExportPayload = {
      collection,
      exportedAt: new Date().toISOString(),
      docs,
      totalDocs: docs.length,
    }

    if (includeMediaFiles) {
      if (!isMediaCollection(collection)) {
        return Response.json(
          { error: 'Media file export is only supported for the "media" collection' },
          { status: 400 },
        )
      }

      const { entries, missingFiles, totalFiles } = await readMediaFilesForExport(
        docs.filter((doc): doc is Record<string, unknown> =>
          Boolean(doc && typeof doc === 'object'),
        ),
      )

      payload.mediaMigration = {
        missingFiles,
        totalFiles,
      }

      const archive = createTarArchive([
        {
          data: Buffer.from(JSON.stringify(payload, null, 2), 'utf8'),
          name: MEDIA_EXPORT_MANIFEST_FILENAME,
        },
        ...entries,
      ])

      return new Response(archive as unknown as BodyInit, {
        headers: {
          'Content-Disposition': `attachment; filename="${collection}-media-export-${payload.exportedAt.replace(/[:.]/g, '-')}.tar"`,
          'Content-Type': 'application/x-tar',
        },
      })
    }

    return Response.json(payload)
  },
}

const importEndpoint: Endpoint = {
  path: '/migration/import',
  method: 'post',
  handler: async (req) => {
    const unauthorized = requireAuthedUser(req)
    if (unauthorized) return unauthorized

    if (!req.formData) {
      return Response.json({ error: 'Expected multipart form data' }, { status: 400 })
    }

    const formData = await req.formData()
    const collection = formData.get('collection')
    const payloadFile = formData.get('file')
    const includeMediaFiles = parseMediaMigrationFlagFromFormData(formData)

    if (typeof collection !== 'string') {
      return Response.json({ error: 'Missing collection' }, { status: 400 })
    }

    const invalidCollection = requireCollection(req, collection)
    if (invalidCollection) return invalidCollection

    if (!(payloadFile instanceof File)) {
      return Response.json(
        { error: includeMediaFiles ? 'Missing tar file' : 'Missing JSON or redirect CSV file' },
        { status: 400 },
      )
    }

    if (includeMediaFiles) {
      if (!isMediaCollection(collection)) {
        return Response.json(
          { error: 'Media file import is only supported for the "media" collection' },
          { status: 400 },
        )
      }

      let archiveEntries: TarEntry[]

      try {
        archiveEntries = parseTarArchive(Buffer.from(await payloadFile.arrayBuffer()))
      } catch (error) {
        return Response.json(
          {
            error: error instanceof Error ? error.message : 'Invalid media migration tar archive',
          },
          { status: 400 },
        )
      }

      const manifestEntry = archiveEntries.find(
        (entry) => entry.name === MEDIA_EXPORT_MANIFEST_FILENAME,
      )

      if (!manifestEntry) {
        return Response.json(
          { error: `Archive is missing ${MEDIA_EXPORT_MANIFEST_FILENAME}` },
          { status: 400 },
        )
      }

      let parsedManifest: unknown

      try {
        parsedManifest = JSON.parse(manifestEntry.data.toString('utf8'))
      } catch {
        return Response.json({ error: 'Invalid media migration manifest JSON' }, { status: 400 })
      }

      const docs = parseDocsFromUnknown(parsedManifest)

      if (!docs) {
        return Response.json(
          { error: 'Media migration manifest must contain a docs array' },
          { status: 400 },
        )
      }

      const fileEntries = archiveEntries.filter(
        (entry) => entry.type !== '5' && entry.name.startsWith(`${MEDIA_EXPORT_FILES_DIRNAME}/`),
      )

      await fs.mkdir(MEDIA_STATIC_DIR, { recursive: true })

      for (const entry of fileEntries) {
        const relativePath = entry.name.slice(MEDIA_EXPORT_FILES_DIRNAME.length + 1)
        if (!relativePath || !isSafeArchivePath(relativePath) || relativePath.includes('/'))
          continue

        await fs.writeFile(path.join(MEDIA_STATIC_DIR, relativePath), entry.data)
      }

      let created = 0
      let updated = 0
      const errors: Array<{ index: number; error: string }> = []

      for (let index = 0; index < docs.length; index += 1) {
        const item = docs[index]

        if (!item || typeof item !== 'object') {
          errors.push({ index, error: 'Document must be an object' })
          continue
        }

        try {
          const result = await upsertMediaDocument({
            doc: item as Record<string, unknown>,
            req,
          })

          if (result === 'created') created += 1
          else updated += 1
        } catch (error) {
          errors.push({
            index,
            error: error instanceof Error ? error.message : 'Unknown media import error',
          })
        }
      }

      return Response.json({
        collection,
        created,
        updated,
        failed: errors.length,
        filesRestored: fileEntries.length,
        errors,
      })
    }

    const isCSV = /\.csv$/i.test(payloadFile.name) || payloadFile.type === 'text/csv'
    if (isCSV) {
      if (collection !== 'redirects') {
        return Response.json(
          { error: 'CSV import is only supported for redirects' },
          { status: 400 },
        )
      }

      let parsedCSV: ReturnType<typeof parseRedirectCSV>
      try {
        parsedCSV = parseRedirectCSV(await payloadFile.text())
      } catch (error) {
        return Response.json(
          { error: error instanceof Error ? error.message : 'Invalid redirect CSV' },
          { status: 400 },
        )
      }

      const { errors, redirects, skipped } = parsedCSV
      const existing = await req.payload.find({
        collection: 'redirects',
        depth: 0,
        limit: 0,
        pagination: false,
        select: { from: true },
        overrideAccess: false,
        req,
        user: req.user,
      })
      const existingIDs = new Map<string, string>()
      for (const doc of existing.docs) {
        try {
          const from = normalizeRedirectSource(doc.from)
          if (!existingIDs.has(from)) existingIDs.set(from, doc.id)
        } catch {
          // Invalid legacy sources must not prevent valid rows from importing.
        }
      }
      let created = 0
      let updated = 0
      for (const { row, data } of redirects) {
        try {
          const existingID = existingIDs.get(data.from)
          if (existingID) {
            await req.payload.update({
              collection: 'redirects',
              id: existingID,
              data,
              overrideAccess: false,
              req,
              user: req.user,
            })
            updated += 1
          } else {
            const doc = await req.payload.create({
              collection: 'redirects',
              data,
              overrideAccess: false,
              req,
              user: req.user,
            })
            existingIDs.set(data.from, doc.id)
            created += 1
          }
        } catch (error) {
          errors.push({
            row,
            error: error instanceof Error ? error.message : 'Unknown import error',
          })
        }
      }
      return Response.json({
        collection,
        imported: created + updated,
        created,
        updated,
        skipped,
        failed: errors.length,
        errors,
      })
    }

    let parsed: unknown
    try {
      parsed = JSON.parse(await payloadFile.text())
    } catch {
      return Response.json({ error: 'Invalid JSON file' }, { status: 400 })
    }

    const docs = parseDocsFromUnknown(parsed)

    if (!docs) {
      return Response.json(
        { error: 'JSON must be an array or an object with a docs array' },
        { status: 400 },
      )
    }

    const slug = collection as CollectionSlug
    let imported = 0
    const errors: Array<{ index: number; error: string }> = []

    for (let index = 0; index < docs.length; index += 1) {
      const item = docs[index]
      if (!item || typeof item !== 'object') {
        errors.push({ index, error: 'Document must be an object' })
        continue
      }

      const {
        id: _id,
        createdAt: _createdAt,
        updatedAt: _updatedAt,
        ...data
      } = item as Record<string, unknown>

      try {
        await req.payload.create({
          collection: slug,
          data,
          overrideAccess: false,
          req,
          user: req.user,
        })

        imported += 1
      } catch (error) {
        errors.push({
          index,
          error: error instanceof Error ? error.message : 'Unknown import error',
        })
      }
    }

    return Response.json({
      collection,
      imported,
      failed: errors.length,
      errors,
    })
  },
}

const importXmlEndpoint: Endpoint = {
  path: '/migration/import-xml',
  method: 'post',
  handler: async (req) => {
    const unauthorized = requireAuthedUser(req)
    if (unauthorized) return unauthorized

    if (!req.formData) {
      return Response.json({ error: 'Expected multipart form data' }, { status: 400 })
    }

    const formData = await req.formData()
    const collection = formData.get('collection')
    const payloadFile = formData.get('file')

    if (typeof collection !== 'string') {
      return Response.json({ error: 'Missing collection' }, { status: 400 })
    }

    const invalidCollection = requireCollection(req, collection)
    if (invalidCollection) return invalidCollection

    if (!(payloadFile instanceof File)) {
      return Response.json({ error: 'Missing XML file' }, { status: 400 })
    }

    const xml = await payloadFile.text()
    const posts = parseRssItems(xml)

    if (posts.length === 0) {
      return Response.json(
        {
          error:
            'No posts found in XML. Supported formats: WordPress WXR or Squarespace RSS-like export.',
        },
        { status: 400 },
      )
    }

    const slug = collection as CollectionSlug
    const fieldNames = getCollectionFieldNameSet(req, slug)
    const canSetSlug = fieldNames.has('slug')
    const canSetPublishedAt = fieldNames.has('publishedAt')
    const canSetStatus = fieldNames.has('_status')
    const canSetCategories = fieldNames.has('categories')
    const canSetHeroImage = fieldNames.has('heroImage')

    let imported = 0
    const errors: Array<{ title: string; error: string }> = []
    const warnings: Array<{ title: string; warning: string }> = []
    const categoryIDCache = new Map<string, string | null>()
    const mediaIDCache = new Map<string, string | null>()

    for (const post of posts) {
      try {
        const [categoryIDs, heroImageID] = await Promise.all([
          canSetCategories
            ? resolveCategoryIDs({ categories: post.categories, cache: categoryIDCache, req })
            : Promise.resolve([]),
          canSetHeroImage
            ? resolveMediaIDFromURL({ mediaURL: post.imageURL, cache: mediaIDCache, req })
            : Promise.resolve(null),
        ])

        if (canSetHeroImage && post.imageURL && !heroImageID) {
          warnings.push({
            title: post.title,
            warning: `Could not import hero image from URL: ${post.imageURL}`,
          })
        }

        if (canSetCategories && post.categories.length > 0 && categoryIDs.length === 0) {
          warnings.push({
            title: post.title,
            warning: `Could not resolve categories: ${post.categories.join(', ')}`,
          })
        }

        const isPublished = post.status
          ? ['publish', 'published'].includes(post.status.toLowerCase())
          : Boolean(post.publishedAt)

        await req.payload.create({
          collection: slug,
          data: {
            title: post.title,
            ...(canSetSlug && post.slug ? { slug: post.slug } : {}),
            content: toLexicalFromHtml(post.content) as never,
            ...(canSetPublishedAt && post.publishedAt ? { publishedAt: post.publishedAt } : {}),
            ...(canSetStatus ? { _status: isPublished ? 'published' : 'draft' } : {}),
            ...(canSetCategories && categoryIDs.length > 0 ? { categories: categoryIDs } : {}),
            ...(canSetHeroImage && heroImageID ? { heroImage: heroImageID } : {}),
          },
          overrideAccess: false,
          req,
          user: req.user,
        })

        imported += 1
      } catch (error) {
        errors.push({
          title: post.title,
          error: error instanceof Error ? error.message : 'Unknown XML import error',
        })
      }
    }

    return Response.json({
      collection,
      discovered: posts.length,
      imported,
      failed: errors.length,
      errors,
      warnings,
    })
  },
}

export const adminMigrationEndpoints: Endpoint[] = [
  exportEndpoint,
  importEndpoint,
  importXmlEndpoint,
]
