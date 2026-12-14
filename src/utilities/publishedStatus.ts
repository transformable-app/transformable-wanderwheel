import type { Where } from 'payload'

export const getPublishedStatusWhere = (): Where => ({
  _status: { equals: 'published' },
})
