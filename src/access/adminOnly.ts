import type { PayloadRequest } from 'payload'

import { checkRole } from '@/access/utilities'

export const adminOnly = ({ req: { user } }: { req: PayloadRequest }): boolean => {
  if (user) return checkRole(['Admin'], user)

  return false
}
