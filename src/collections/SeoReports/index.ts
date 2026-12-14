import type { CollectionConfig, Endpoint, PayloadRequest } from 'payload'

import { APIError } from 'payload'
import { adminOnly } from '@/access/adminOnly'

import { normalizeSiteUrl } from '@/lib/seo/normalizeSiteUrl'

const queueSeoScan = async ({ id, req }: { id: string; req: PayloadRequest }) => {
  return (req.payload.jobs.queue as any)({
    input: {
      reportID: id,
      triggeredBy: 'manual',
      triggeredByUser: req.user?.id,
    },
    overrideAccess: true,
    req,
    task: 'runSeoScan',
  })
}

const runAllEndpoint: Endpoint = {
  path: '/run-all',
  method: 'post',
  handler: async (req) => {
    if (!adminOnly({ req })) {
      throw new APIError('Unauthorized', 401)
    }

    const { docs } = await (req.payload.find as any)({
      collection: 'seo-reports',
      depth: 0,
      overrideAccess: true,
      pagination: false,
      req,
      where: {
        enabled: {
          equals: true,
        },
      },
    })

    const jobs = await Promise.all(
      docs.map((report: { id: string }) => queueSeoScan({ id: report.id, req })),
    )

    return Response.json({
      ok: true,
      queued: docs.length,
      jobs,
    })
  },
}

const runEndpoint: Endpoint = {
  path: '/:id/run',
  method: 'post',
  handler: async (req) => {
    if (!adminOnly({ req })) {
      throw new APIError('Unauthorized', 401)
    }

    const id = typeof req.routeParams?.id === 'string' ? req.routeParams.id : undefined
    if (!id) {
      throw new APIError('Missing SEO report ID', 400)
    }

    const report = await (req.payload.findByID as any)({
      collection: 'seo-reports',
      id,
      depth: 0,
      overrideAccess: true,
      req,
    })

    if (!report.enabled) {
      throw new APIError('This SEO report is disabled', 400)
    }

    const job = await queueSeoScan({ id, req })

    return Response.json({
      ok: true,
      job,
    })
  },
}

export const SeoReports: CollectionConfig<'seo-reports'> = {
  slug: 'seo-reports',
  labels: {
    singular: 'SEO Report Config',
    plural: 'SEO Report Configs',
  },
  access: {
    admin: ({ req }) => Boolean(adminOnly({ req })),
    create: adminOnly,
    delete: adminOnly,
    read: adminOnly,
    update: adminOnly,
  },
  admin: {
    components: {
      edit: {
        beforeDocumentControls: [
          '@/app/(payload)/components/SeoReports/RunButton#RunSeoReportButton',
        ],
      },
      views: {
        list: {
          actions: [
            '@/app/(payload)/components/SeoReports/RunAllButton#RunAllSeoReportsButton',
          ],
        },
      },
    },
    defaultColumns: ['name', 'siteUrl', 'enabled', 'lastStatus', 'lastFailedCount', 'lastRunAt'],
    group: 'System',
    useAsTitle: 'name',
  },
  endpoints: [runAllEndpoint, runEndpoint],
  hooks: {
    beforeValidate: [
      ({ data }) => {
        if (typeof data?.siteUrl === 'string' && data.siteUrl.trim()) {
          data.siteUrl = normalizeSiteUrl(data.siteUrl)
        }

        return data
      },
    ],
  },
  fields: [
    {
      name: 'name',
      type: 'text',
      required: true,
    },
    {
      name: 'enabled',
      type: 'checkbox',
      defaultValue: true,
    },
    {
      name: 'siteUrl',
      type: 'text',
      required: true,
      label: 'Site URL',
      admin: {
        description:
          'Public site URL used for sitemap discovery and internal link resolution. No trailing slash.',
      },
    },
    {
      name: 'runMode',
      type: 'select',
      defaultValue: 'manual',
      options: [
        { label: 'Manual', value: 'manual' },
        { label: 'Scheduled', value: 'scheduled' },
        { label: 'Deploy Hook', value: 'deploy-hook' },
      ],
      required: true,
    },
    {
      name: 'schedule',
      type: 'group',
      admin: {
        condition: (_, siblingData) => siblingData?.runMode === 'scheduled',
      },
      fields: [
        {
          name: 'cron',
          type: 'text',
          admin: {
            description:
              'Cron expression for external scheduling. The runner endpoint still controls job execution.',
          },
          label: 'Cron expression',
        },
        {
          name: 'timezone',
          type: 'text',
          defaultValue: 'America/New_York',
        },
      ],
    },
    {
      type: 'tabs',
      tabs: [
        {
          label: 'Latest Run',
          fields: [
            {
              name: 'lastRun',
              type: 'relationship',
              relationTo: 'seo-report-runs',
              admin: {
                readOnly: true,
              },
            },
            {
              name: 'lastStatus',
              type: 'select',
              admin: {
                readOnly: true,
              },
              defaultValue: 'never_run',
              options: [
                { label: 'Never run', value: 'never_run' },
                { label: 'Queued', value: 'queued' },
                { label: 'Running', value: 'running' },
                { label: 'Completed', value: 'completed' },
                { label: 'Failed', value: 'failed' },
                { label: 'Errored', value: 'errored' },
              ],
            },
            {
              name: 'lastScannedCount',
              type: 'number',
              admin: {
                readOnly: true,
              },
            },
            {
              name: 'lastFailedCount',
              type: 'number',
              admin: {
                readOnly: true,
              },
            },
            {
              name: 'lastWarningCount',
              type: 'number',
              admin: {
                readOnly: true,
              },
            },
            {
              name: 'lastRunAt',
              type: 'date',
              admin: {
                readOnly: true,
              },
            },
            {
              name: 'nextRunAt',
              type: 'date',
              admin: {
                condition: (_, siblingData) => siblingData?.runMode === 'scheduled',
                readOnly: true,
              },
            },
            { name: 'searchConsoleSummary', type: 'json', admin: { readOnly: true, description: 'Latest Search Console aggregate for this report site.' } },
          ],
        },
      ],
    },
  ],
}
