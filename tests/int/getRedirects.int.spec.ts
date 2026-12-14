import { beforeEach, describe, expect, it, vi } from 'vitest'

const { find, findByID } = vi.hoisted(() => ({ find: vi.fn(), findByID: vi.fn() }))
vi.mock('@payload-config', () => ({ default: {} }))
vi.mock('payload', () => ({ getPayload: async () => ({ find, findByID }) }))

import { getRedirectDocument, getRedirects } from '@/utilities/getRedirects'

beforeEach(() => vi.clearAllMocks())

describe('public redirect queries', () => {
  it('should load all rules and populate references using public access', async () => {
    const docs = [{ id: 'rule', from: '/old', to: { url: '/new' } }]
    find.mockResolvedValueOnce({ docs })
    expect(await getRedirects()).toEqual(docs)
    expect(find).toHaveBeenCalledWith({
      collection: 'redirects',
      depth: 1,
      limit: 0,
      pagination: false,
      overrideAccess: false,
    })
  })

  it('should look up an unpopulated destination by ID using public access', async () => {
    findByID.mockResolvedValueOnce(null)
    expect(await getRedirectDocument('pages', 'missing')).toBeNull()
    expect(findByID).toHaveBeenCalledWith({
      collection: 'pages',
      id: 'missing',
      depth: 0,
      select: { slug: true },
      disableErrors: true,
      overrideAccess: false,
    })
  })
})
