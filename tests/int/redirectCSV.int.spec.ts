import { describe, expect, it, vi } from 'vitest'
import type { PayloadRequest } from 'payload'
import type { Page, Post } from '@/payload-types'
import { parseRedirectCSV, redirectsToCSV } from '@/utilities/redirectCSV'
import { normalizeRedirectLinks } from '@/hooks/normalizeRedirectLinks'
import { adminMigrationEndpoints } from '@/endpoints/adminMigration'

describe('redirect CSV format', () => {
  it('should accept spreadsheet headers, BOM, CRLF, quoted commas, and blank rows', () => {
    const result = parseRedirectCSV(
      '\uFEFFFrom,To\r\nHTTPS://Example.com/OLD/,"HTTPS://Example.com/NEW?A=B,C"\r\n,\r\n',
    )
    expect(result).toEqual({
      redirects: [
        {
          row: 2,
          data: {
            from: '/old',
            to: { type: 'custom', url: 'https://example.com/new?a=b,c' },
          },
        },
      ],
      errors: [],
      skipped: 1,
    })
  })

  it('should accept reordered case-insensitive headers and lowercase site paths', () => {
    expect(parseRedirectCSV('to,FROM\n/New.PDF,/Old/').redirects[0].data).toEqual({
      from: '/old',
      to: { type: 'custom', url: '/new.pdf' },
    })
  })

  it('should report invalid rows without losing valid rows or spreadsheet row numbers', () => {
    const result = parseRedirectCSV(
      'From,To\n,\n/old,\n/old,https://example.com/postshttps://example.com/new\n/old,javascript:alert(1)\n/same/,https://redirect.invalid/same\n/good,/new',
    )
    expect(result.errors.map(({ row }) => row)).toEqual([3, 4, 5, 6])
    expect(result.redirects).toHaveLength(1)
    expect(result.redirects[0].row).toBe(7)
  })

  it.each([
    'Source,Destination\n/a,/b',
    'From,From\n/a,/b',
    'From,To,Other\n/a,/b,x',
    'From,To\n"/a,/b',
  ])('should reject invalid headers and broken CSV: %s', (input) => {
    expect(() => parseRedirectCSV(input)).toThrow()
  })

  it('should allow an external destination with the same path', () => {
    expect(parseRedirectCSV('From,To\nhttps://old.example/a,https://new.example/a').errors).toEqual(
      [],
    )
  })

  it('should export lowercase absolute URLs and round trip commas and quotes', () => {
    const docs = [
      {
        from: '/OLD/',
        to: { type: 'custom' as const, url: 'https://Example.com/New?A=B,C="D"' },
      },
    ]
    const csv = redirectsToCSV(docs, 'https://Example.com')
    expect(csv).toContain('From,To\r\n')
    expect(csv).toContain('https://example.com/new?a=b,c=""d""')
    expect(parseRedirectCSV(csv).redirects[0].data).toEqual({
      from: '/old',
      to: { type: 'custom', url: 'https://example.com/new?a=b,c="d"' },
    })
  })

  it('should export populated page and post references', () => {
    const csv = redirectsToCSV(
      [
        {
          from: '/OLD-PAGE',
          to: {
            type: 'reference',
            reference: { relationTo: 'pages', value: { slug: 'New-Page' } as Page },
          },
        },
        {
          from: '/OLD-POST',
          to: {
            type: 'reference',
            reference: { relationTo: 'posts', value: { slug: 'New-Post' } as Post },
          },
        },
      ],
      'https://example.com',
    )
    expect(csv).toContain('https://example.com/new-page')
    expect(csv).toContain('https://example.com/posts/new-post')
  })

  it('should report unresolved references instead of exporting blank destinations', () => {
    expect(() =>
      redirectsToCSV(
        [
          {
            from: '/old',
            to: { type: 'reference', reference: { relationTo: 'pages', value: 'missing' } },
          },
        ],
        'https://example.com',
      ),
    ).toThrow('no exportable destination')
  })

  it('should normalize JSON imports and manual saves through the collection hook', () => {
    const data = {
      from: 'HTTPS://Example.com/OLD/',
      to: { type: 'custom', url: ' HTTPS://Example.com/New.PDF ' },
    }
    normalizeRedirectLinks({ data } as unknown as Parameters<typeof normalizeRedirectLinks>[0])
    expect(data.from).toBe('/old')
    expect(data.to.url).toBe('https://example.com/new.pdf')
  })
})

describe('redirect migration endpoints', () => {
  const importEndpoint = adminMigrationEndpoints.find(({ path }) => path === '/migration/import')!
  const exportEndpoint = adminMigrationEndpoints.find(({ path }) => path === '/migration/export')!

  const request = (csv: string, collection = 'redirects') => {
    const form = new FormData()
    form.append('collection', collection)
    form.append('file', new File([csv], 'redirects.csv', { type: 'text/csv' }))
    const docs: Array<{ id: string; from: string }> = []
    const payload = {
      collections: { redirects: {}, pages: {} },
      find: vi.fn(async (_args: unknown) => ({
        docs: [...docs],
        totalPages: 1,
      })),
      create: vi.fn(async (args: { data: { from: string } }) => {
        const doc = { id: String(docs.length), ...args.data }
        docs.push(doc)
        return doc
      }),
      update: vi.fn(async (_args: { data: unknown }) => ({})),
    }
    const req = {
      user: { id: 'admin', roleNames: ['Admin'] },
      payload,
      formData: async () => form,
    } as unknown as PayloadRequest
    return { req, payload }
  }

  it('should create and update repeated lowercase source paths with user permissions', async () => {
    const { req, payload } = request(
      'From,To\nhttps://example.com/OLD/,/FIRST\n/old,/LAST\n,\n/bad,',
    )
    const response = await importEndpoint.handler(req)
    expect(await response.json()).toMatchObject({
      created: 1,
      updated: 1,
      imported: 2,
      skipped: 1,
      failed: 1,
      errors: [{ row: 5 }],
    })
    expect(payload.create.mock.calls[0][0].data).toEqual({
      from: '/old',
      to: { type: 'custom', url: '/first' },
    })
    expect(payload.update.mock.calls[0][0]).toMatchObject({
      data: { from: '/old', to: { url: '/last' } },
    })
    for (const mock of [payload.find, payload.create, payload.update]) {
      for (const [args] of mock.mock.calls)
        expect(args).toMatchObject({ req, user: req.user, overrideAccess: false })
    }
  })

  it('should reject unauthenticated imports before reading files', async () => {
    const { req, payload } = request('From,To\n/old,/new')
    req.user = null
    expect((await importEndpoint.handler(req)).status).toBe(401)
    expect(payload.create).not.toHaveBeenCalled()
  })

  it('should reject malformed CSV before looking up or changing redirects', async () => {
    const { req, payload } = request('Source,Destination\n/old,/new')
    expect((await importEndpoint.handler(req)).status).toBe(400)
    expect(payload.find).not.toHaveBeenCalled()
    expect(payload.create).not.toHaveBeenCalled()
  })

  it('should update legacy mixed-case sources with trailing slashes', async () => {
    const { req, payload } = request('From,To\n/OLD,/new')
    payload.find.mockResolvedValueOnce({ docs: [{ id: 'legacy', from: '/Old/' }], totalPages: 1 })
    expect(await (await importEndpoint.handler(req)).json()).toMatchObject({
      created: 0,
      updated: 1,
    })
    expect(payload.create).not.toHaveBeenCalled()
    expect(payload.update).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 'legacy',
        data: { from: '/old', to: { type: 'custom', url: '/new' } },
      }),
    )
  })

  it('should restrict CSV imports to redirects', async () => {
    const { req, payload } = request('From,To\n/old,/new', 'pages')
    expect((await importEndpoint.handler(req)).status).toBe(400)
    expect(payload.create).not.toHaveBeenCalled()
  })

  it('should report denied writes as row errors', async () => {
    const { req, payload } = request('From,To\n/old,/new')
    payload.create.mockRejectedValueOnce(new Error('Forbidden'))
    expect(await (await importEndpoint.handler(req)).json()).toMatchObject({
      imported: 0,
      failed: 1,
      errors: [{ row: 2, error: 'Forbidden' }],
    })
  })

  it('should export paginated CSV with references populated and access enforced', async () => {
    const { req, payload } = request('')
    const exportReq = {
      ...req,
      url: 'https://example.com/api/migration/export?collection=redirects&format=csv',
    } as PayloadRequest
    payload.find.mockResolvedValueOnce({
      docs: [{ id: '1', from: '/OLD', to: { type: 'custom', url: '/NEW' } }],
      totalPages: 2,
    } as never)
    payload.find.mockResolvedValueOnce({ docs: [], totalPages: 2 })
    const response = await exportEndpoint.handler(exportReq)
    expect(response.headers.get('Content-Type')).toBe('text/csv; charset=utf-8')
    expect(await response.text()).toContain('/old')
    expect(payload.find).toHaveBeenCalledTimes(2)
    expect(payload.find).toHaveBeenCalledWith(
      expect.objectContaining({
        depth: 1,
        page: 2,
        overrideAccess: false,
        req: exportReq,
        user: req.user,
      }),
    )
  })
})
