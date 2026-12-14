import type { Access, Where } from 'payload'

import { checkRole } from './utilities'

const getRoleIDs = (user: unknown): string[] => {
  if (!user || typeof user !== 'object' || !Array.isArray((user as { roles?: unknown }).roles)) return []
  return ((user as { roles: unknown[] }).roles)
    .map((role) => typeof role === 'string' ? role : role && typeof role === 'object' && 'id' in role ? (role as { id?: unknown }).id : undefined)
    .filter((id): id is string => typeof id === 'string')
}

const publicPagesQuery: Where = { and: [{ _status: { equals: 'published' } }, { roles: { exists: false } }] }

export const pageReadAccess: Access = ({ req: { user } }) => {
  if (!user) return publicPagesQuery
  if (checkRole(['Admin'], user)) return true

  const roleIDs = getRoleIDs(user)
  if (roleIDs.length === 0) return publicPagesQuery

  return { or: [{ roles: { exists: false } }, { roles: { in: roleIDs } }] }
}
