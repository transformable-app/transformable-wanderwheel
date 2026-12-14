import { APIError, type PayloadRequest } from 'payload'

export const pageRevision = 'profilePageRevision'
export const pageHistory = 'profilePageVersionIDs'

type PendingWrite = {
  baseRevision: string | null
  publication?: Record<string, Record<string, unknown>>
  revision: string
}

const standaloneStorage = new WeakSet<object>()
const writes = Symbol('profilePageWrites')
const bases = Symbol('profilePageBases')
type PageRequest = Partial<PayloadRequest> & {
  [bases]?: Map<string, string | null>
  [writes]?: Map<string, PendingWrite>
}

export function usesStandalonePageStorage(db: object) {
  return standaloneStorage.has(db)
}

export function enableStandalonePageStorage(db: object) {
  standaloneStorage.add(db)
}

export function pendingPageWrites(req?: PageRequest) {
  return req?.[writes]
}

export function pinPageRevision(req: PageRequest, id: string, revision: string | null) {
  req[bases] ??= new Map()
  req[bases].set(id.toLowerCase(), revision)
}

export function pinnedPageRevision(req: PageRequest, id: string) {
  return req[bases]?.get(id.toLowerCase())
}

export function preparePageWrite(req: PageRequest, id: string, write: PendingWrite) {
  // Nested Local API calls can replace req.context, and restores can proxy the request.
  req[writes] ??= new Map()
  req[writes].set(id, write)
}

export function pageWriteConflict(status: 409 | 412) {
  return new APIError('The page revision changed. Read the current draft before retrying.', status)
}
