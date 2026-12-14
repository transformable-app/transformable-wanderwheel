import type { Endpoint } from 'payload'
import { submissionToPDF, submissionsToCSV } from '@/utilities/formSubmissionExports'
import { adminOnly } from '@/access/adminOnly'

const unauthorized = (req: Parameters<NonNullable<Endpoint['handler']>>[0]) =>
  adminOnly({ req }) ? null : Response.json({ error: 'Unauthorized' }, { status: 401 })

export const formSubmissionExportEndpoints: Endpoint[] = [
  {
    path: '/export-csv',
    method: 'get',
    handler: async (req) => {
      const denied = unauthorized(req)
      if (denied) return denied

      const form = new URL(req.url || 'http://localhost').searchParams.get('form')
      if (!form) return Response.json({ error: 'A form ID is required' }, { status: 400 })

      const result = await req.payload.find({
        collection: 'form-submissions',
        depth: 1,
        limit: 0,
        sort: '-createdAt',
        where: { form: { equals: form } },
        overrideAccess: false,
        req,
        user: req.user,
      })

      return new Response(submissionsToCSV(result.docs), {
        headers: {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': `attachment; filename="form-submissions-${new Date().toISOString().slice(0, 10)}.csv"`,
        },
      })
    },
  },
  {
    path: '/export-pdf/:id',
    method: 'get',
    handler: async (req) => {
      const denied = unauthorized(req)
      if (denied) return denied

      const id = req.routeParams?.id
      if (!id) return Response.json({ error: 'Missing submission ID' }, { status: 400 })

      const submission = await req.payload.findByID({
        collection: 'form-submissions',
        id: String(id),
        depth: 1,
        overrideAccess: false,
        req,
        user: req.user,
      })
      const pdf = submissionToPDF(submission)

      return new Response(new Uint8Array(pdf), {
        headers: {
          'Cache-Control': 'no-store',
          'Content-Type': 'application/pdf',
          'Content-Disposition': `attachment; filename="form-submission-${id}.pdf"`,
        },
      })
    },
  },
]
