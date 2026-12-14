import { beforeEach, describe, expect, it, vi } from 'vitest'
import { getSortedRoutes } from 'next/dist/shared/lib/router/utils/sorted-routes'
import { getRouteRegex } from 'next/dist/shared/lib/router/utils/route-regex'
import type { Redirect } from '@/payload-types'

const { readRedirects, readDocument, redirect, notFound, revalidateTag } = vi.hoisted(() => ({
  readRedirects: vi.fn<() => Promise<Redirect[]>>(),
  readDocument: vi.fn(),
  redirect: vi.fn((url: string) => {
    throw new Error(`REDIRECT:${url}`)
  }),
  notFound: vi.fn(() => {
    throw new Error('NOT_FOUND')
  }),
  revalidateTag: vi.fn(),
}))

vi.mock('@/utilities/getRedirects', () => ({
  getCachedRedirects: () => readRedirects,
  getRedirectDocument: readDocument,
}))
vi.mock('next/navigation', () => ({ redirect, notFound }))
vi.mock('next/cache', () => ({ revalidateTag }))

import LegacyRedirectPage, { dynamic } from '@/app/(frontend)/[...redirectPath]/page'
import { PayloadRedirects } from '@/components/PayloadRedirects'
import { revalidateRedirects } from '@/hooks/revalidateRedirects'

beforeEach(() => {
  vi.clearAllMocks()
  readRedirects.mockResolvedValue([])
})

describe('legacy redirect routing', () => {
  it.each([
    ['/visit-us/boogersburg', 'https://example.com/boogersburg'],
    ['/research-explore/educator-resources', 'https://example.com/educator-resources'],
    ['/old-post/feed', 'https://example.com/posts/old-post'],
    ['/wp-content/uploads/2025/09/old.pdf', 'https://example.com/api/media/file/old.pdf'],
  ])('should resolve imported nested source %s', async (from, target) => {
    readRedirects.mockResolvedValue([{ from, to: { type: 'custom', url: target } } as Redirect])
    const page = await LegacyRedirectPage({
      params: Promise.resolve({ redirectPath: from.slice(1).split('/') }),
    })
    await expect(PayloadRedirects(page.props)).rejects.toThrow(`REDIRECT:${target}`)
  })

  it('should keep existing content and API routes ahead of the legacy fallback', () => {
    const routes = getSortedRoutes([
      '/[...redirectPath]',
      '/[slug]',
      '/posts/[slug]',
      '/services/[slug]',
      '/api/[...slug]',
      '/admin/[[...segments]]',
    ])
    const match = (url: string) => routes.find((route) => getRouteRegex(route).re.test(url))
    expect(match('/visit-us/boogersburg')).toBe('/[...redirectPath]')
    expect(match('/old-post/feed')).toBe('/[...redirectPath]')
    expect(match('/about')).toBe('/[slug]')
    expect(match('/posts/example')).toBe('/posts/[slug]')
    expect(match('/services/example')).toBe('/services/[slug]')
    expect(match('/api/media/file/example.pdf')).toBe('/api/[...slug]')
    expect(match('/admin/collections/redirects')).toBe('/admin/[[...segments]]')
  })

  it('should return a 404 when an unmatched legacy path has no redirect', async () => {
    const page = await LegacyRedirectPage({
      params: Promise.resolve({ redirectPath: ['missing', 'page'] }),
    })
    await expect(PayloadRedirects(page.props)).rejects.toThrow('NOT_FOUND')
    expect(redirect).not.toHaveBeenCalled()
  })

  it('should check new rules after a previous 404 rather than statically caching the fallback', async () => {
    expect(dynamic).toBe('force-dynamic')
    const page = await LegacyRedirectPage({
      params: Promise.resolve({ redirectPath: ['old', 'path'] }),
    })
    await expect(PayloadRedirects(page.props)).rejects.toThrow('NOT_FOUND')
    readRedirects.mockResolvedValue([
      { from: '/old/path', to: { type: 'custom', url: '/new' } } as Redirect,
    ])
    await expect(PayloadRedirects(page.props)).rejects.toThrow('REDIRECT:/new')
  })

  it('should continue matching lowercase paths and legacy absolute sources with trailing slashes', async () => {
    readRedirects.mockResolvedValue([
      {
        from: 'https://example.com/OLD/Path/',
        to: { type: 'custom', url: '/NEW' },
      } as Redirect,
    ])
    await expect(PayloadRedirects({ url: '/old/path' })).rejects.toThrow('REDIRECT:/new')
  })

  it.each(['pages', 'posts'] as const)(
    'should use the selected %s reference over a stale custom URL',
    async (relationTo) => {
      readRedirects.mockResolvedValue([
        {
          from: '/old',
          to: {
            type: 'reference',
            url: '/stale',
            reference: { relationTo, value: { id: 'doc', slug: 'New' } },
          },
        } as Redirect,
      ])
      await expect(PayloadRedirects({ url: '/old' })).rejects.toThrow(
        `REDIRECT:${relationTo === 'pages' ? '' : '/posts'}/new`,
      )
    },
  )

  it('should resolve unpopulated references by ID', async () => {
    readRedirects.mockResolvedValue([
      {
        from: '/old',
        to: { type: 'reference', reference: { relationTo: 'pages', value: 'doc-id' } },
      } as Redirect,
    ])
    readDocument.mockResolvedValueOnce({ slug: 'new' })
    await expect(PayloadRedirects({ url: '/old' })).rejects.toThrow('REDIRECT:/new')
    expect(readDocument).toHaveBeenCalledWith('pages', 'doc-id')
  })

  it('should preserve the page when a reference is missing or unreadable', async () => {
    readRedirects.mockResolvedValue([
      {
        from: '/old',
        to: { type: 'reference', reference: { relationTo: 'pages', value: 'missing' } },
      } as Redirect,
    ])
    readDocument.mockResolvedValueOnce(null)
    expect(await PayloadRedirects({ url: '/old', disableNotFound: true })).toBeNull()
    expect(redirect).not.toHaveBeenCalled()
  })

  it.each(['/old', 'javascript:alert(1)'])(
    'should ignore a looping or invalid legacy destination %s',
    async (url) => {
      readRedirects.mockResolvedValue([{ from: '/old', to: { type: 'custom', url } } as Redirect])
      await expect(PayloadRedirects({ url: '/old' })).rejects.toThrow('NOT_FOUND')
      expect(redirect).not.toHaveBeenCalled()
    },
  )

  it('should expire redirect data immediately after a saved change', () => {
    const doc = { id: 'redirect' }
    const logger = { info: vi.fn() }
    expect(
      revalidateRedirects({ doc, req: { payload: { logger } } } as unknown as Parameters<
        typeof revalidateRedirects
      >[0]),
    ).toBe(doc)
    expect(revalidateTag).toHaveBeenCalledWith('redirects', { expire: 0 })
  })
})
