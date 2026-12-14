import type { CollectionConfig, Endpoint, PayloadRequest } from 'payload'

import { APIError } from 'payload'
import { adminOnly } from '@/access/adminOnly'

const queueLinkCheck = async ({ id, req }: { id: string; req: PayloadRequest }) => {
  return (req.payload.jobs.queue as any)({
    input: {
      checkID: id,
      triggeredBy: 'manual',
      triggeredByUser: req.user?.id,
    },
    overrideAccess: true,
    req,
    task: 'runLinkCheck',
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
      collection: 'link-checks',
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
      docs.map((check: { id: string }) => queueLinkCheck({ id: check.id, req })),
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
      throw new APIError('Missing link check ID', 400)
    }

    const check = await (req.payload.findByID as any)({
      collection: 'link-checks',
      id,
      depth: 0,
      overrideAccess: true,
      req,
    })

    if (!check.enabled) {
      throw new APIError('This link check is disabled', 400)
    }

    const job = await queueLinkCheck({ id, req })

    return Response.json({
      ok: true,
      job,
    })
  },
}

export const LinkChecks: CollectionConfig = {
  slug: 'link-checks',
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
        beforeDocumentControls: ['@/app/(payload)/components/LinkChecks/RunButton#RunLinkCheckButton'],
      },
      views: {
        list: {
          actions: [
            '@/app/(payload)/components/LinkChecks/RunAllButton#RunAllLinkChecksButton',
          ],
        },
      },
    },
    defaultColumns: ['name', 'enabled', 'lastStatus', 'lastBrokenCount', 'lastRunAt'],
    group: 'System',
    useAsTitle: 'name',
  },
  endpoints: [runAllEndpoint, runEndpoint],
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
      name: 'targets',
      type: 'array',
      minRows: 1,
      required: true,
      fields: [
        {
          name: 'target',
          type: 'text',
          label: 'URL or path',
          required: true,
        },
      ],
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
          label: 'Linkinator Options',
          fields: [
            {
              name: 'options',
              type: 'group',
              fields: [
                {
                  name: 'recurse',
                  type: 'checkbox',
                  admin: {
                    description:
                      'Follow links and crawl the whole site. Leave off for single-page or shallow checks.',
                  },
                  defaultValue: false,
                },
                {
                  name: 'concurrency',
                  type: 'number',
                  defaultValue: 1,
                  min: 1,
                },
                {
                  name: 'timeout',
                  type: 'number',
                  admin: {
                    description: 'Request timeout in milliseconds.',
                  },
                  defaultValue: 5000,
                  min: 1000,
                },
                {
                  name: 'markdown',
                  type: 'checkbox',
                },
                {
                  name: 'checkCss',
                  type: 'checkbox',
                  label: 'Check CSS URLs',
                },
                {
                  name: 'checkFragments',
                  type: 'checkbox',
                  label: 'Check URL fragments',
                },
                {
                  name: 'cleanUrls',
                  type: 'checkbox',
                  label: 'Clean URLs',
                },
                {
                  name: 'directoryListing',
                  type: 'checkbox',
                  label: 'Directory listing',
                },
                {
                  name: 'redirects',
                  type: 'select',
                  defaultValue: 'allow',
                  options: [
                    { label: 'Allow', value: 'allow' },
                    { label: 'Warn', value: 'warn' },
                    { label: 'Error', value: 'error' },
                  ],
                },
                {
                  name: 'requireHttps',
                  type: 'select',
                  defaultValue: 'off',
                  label: 'Require HTTPS',
                  options: [
                    { label: 'Off', value: 'off' },
                    { label: 'Warn', value: 'warn' },
                    { label: 'Error', value: 'error' },
                  ],
                },
                {
                  name: 'allowInsecureCerts',
                  type: 'checkbox',
                  label: 'Allow insecure certificates',
                },
                {
                  name: 'retry',
                  type: 'checkbox',
                  label: 'Retry 429 responses',
                },
                {
                  name: 'retryErrors',
                  type: 'checkbox',
                  defaultValue: true,
                  label: 'Retry 5xx or unknown errors',
                },
                {
                  name: 'retryErrorsCount',
                  type: 'number',
                  defaultValue: 2,
                  min: 0,
                },
                {
                  name: 'retryErrorsJitter',
                  type: 'number',
                  defaultValue: 2000,
                  min: 0,
                },
                {
                  name: 'userAgent',
                  type: 'text',
                  label: 'User agent',
                },
              ],
            },
          ],
        },
        {
          label: 'Rules',
          fields: [
            {
              name: 'skipPatterns',
              type: 'array',
              admin: {
                description:
                  'Regex strings passed to Linkinator linksToSkip. Defaults skip admin and API routes.',
              },
              defaultValue: [{ pattern: '/admin' }, { pattern: '/api/' }],
              fields: [
                {
                  name: 'pattern',
                  type: 'text',
                  required: true,
                },
              ],
            },
            {
              name: 'ignoredUrls',
              type: 'array',
              admin: {
                description:
                  'Broken URLs to ignore on future runs. Updated when you save ignored results on a run.',
              },
              fields: [
                {
                  name: 'url',
                  type: 'text',
                  required: true,
                },
              ],
            },
            {
              name: 'urlRewrites',
              type: 'array',
              fields: [
                {
                  name: 'pattern',
                  type: 'text',
                  required: true,
                },
                {
                  name: 'replacement',
                  type: 'text',
                  required: true,
                },
              ],
            },
            {
              name: 'headers',
              type: 'array',
              fields: [
                {
                  name: 'key',
                  type: 'text',
                  required: true,
                },
                {
                  name: 'value',
                  type: 'text',
                  required: true,
                  access: {
                    read: ({ req }) => Boolean(adminOnly({ req })),
                    update: ({ req }) => Boolean(adminOnly({ req })),
                  },
                },
              ],
            },
            {
              name: 'statusCodeRules',
              type: 'array',
              fields: [
                {
                  name: 'codePattern',
                  type: 'text',
                  admin: {
                    description: 'Numeric code or pattern such as 403, 4xx, or 5xx.',
                  },
                  required: true,
                },
                {
                  name: 'action',
                  type: 'select',
                  options: [
                    { label: 'OK', value: 'ok' },
                    { label: 'Warn', value: 'warn' },
                    { label: 'Skip', value: 'skip' },
                    { label: 'Error', value: 'error' },
                  ],
                  required: true,
                },
              ],
            },
          ],
        },
        {
          label: 'Latest Run',
          fields: [
            {
              name: 'lastRun',
              type: 'relationship',
              relationTo: 'link-check-runs' as any,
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
                { label: 'Passed', value: 'passed' },
                { label: 'Failed', value: 'failed' },
                { label: 'Errored', value: 'errored' },
              ],
            },
            {
              name: 'lastCheckedCount',
              type: 'number',
              admin: {
                readOnly: true,
              },
            },
            {
              name: 'lastBrokenCount',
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
                date: {
                  pickerAppearance: 'dayAndTime',
                },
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
          ],
        },
      ],
    },
  ],
}
