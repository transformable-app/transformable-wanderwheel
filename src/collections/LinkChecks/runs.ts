import type { CollectionConfig } from 'payload'

import { adminOnly } from '@/access/adminOnly'

import { syncIgnoredUrlsFromRun } from './hooks/syncIgnoredUrlsFromRun'

export const LinkCheckRuns: CollectionConfig = {
  slug: 'link-check-runs',
  hooks: {
    afterChange: [syncIgnoredUrlsFromRun],
  },
  access: {
    admin: ({ req }) => Boolean(adminOnly({ req })),
    create: adminOnly,
    delete: adminOnly,
    read: adminOnly,
    update: adminOnly,
  },
  admin: {
    defaultColumns: ['check', 'status', 'brokenCount', 'startedAt', 'finishedAt'],
    group: 'System',
    useAsTitle: 'id',
  },
  fields: [
    {
      name: 'check',
      type: 'relationship',
      index: true,
      relationTo: 'link-checks' as any,
      required: true,
    },
    {
      name: 'status',
      type: 'select',
      defaultValue: 'queued',
      index: true,
      options: [
        { label: 'Queued', value: 'queued' },
        { label: 'Running', value: 'running' },
        { label: 'Passed', value: 'passed' },
        { label: 'Failed', value: 'failed' },
        { label: 'Errored', value: 'errored' },
        { label: 'Cancelled', value: 'cancelled' },
      ],
      required: true,
    },
    {
      name: 'triggeredBy',
      type: 'select',
      defaultValue: 'manual',
      options: [
        { label: 'Manual', value: 'manual' },
        { label: 'Scheduled', value: 'scheduled' },
        { label: 'Deploy Hook', value: 'deploy-hook' },
        { label: 'API', value: 'api' },
      ],
      required: true,
    },
    {
      name: 'triggeredByUser',
      type: 'relationship',
      relationTo: 'users',
    },
    {
      name: 'startedAt',
      type: 'date',
      index: true,
    },
    {
      name: 'finishedAt',
      type: 'date',
    },
    {
      name: 'durationMs',
      type: 'number',
      label: 'Duration (ms)',
    },
    {
      name: 'targetSnapshot',
      type: 'json',
      required: true,
    },
    {
      name: 'optionsSnapshot',
      type: 'json',
    },
    {
      type: 'row',
      fields: [
        {
          name: 'passed',
          type: 'checkbox',
        },
        {
          name: 'checkedCount',
          type: 'number',
          defaultValue: 0,
        },
        {
          name: 'okCount',
          type: 'number',
          defaultValue: 0,
        },
        {
          name: 'brokenCount',
          type: 'number',
          defaultValue: 0,
          index: true,
        },
        {
          name: 'skippedCount',
          type: 'number',
          defaultValue: 0,
        },
        {
          name: 'warningCount',
          type: 'number',
          defaultValue: 0,
        },
        {
          name: 'redirectCount',
          type: 'number',
          defaultValue: 0,
        },
      ],
    },
    {
      name: 'results',
      type: 'array',
      admin: {
        description: 'Broken links only. Warnings (redirects, insecure HTTP, etc.) are listed below.',
      },
      fields: [
        {
          name: 'ignored',
          type: 'checkbox',
          defaultValue: false,
          label: 'Ignore',
          admin: {
            components: {
              Field: '@/components/Admin/LinkCheckIgnoredField#LinkCheckIgnoredField',
            },
          },
        },
        {
          name: 'url',
          type: 'text',
          required: true,
          admin: {
            readOnly: true,
            components: {
              Field: '@/components/Admin/LinkCheckUrlField#LinkCheckUrlField',
            },
          },
        },
        {
          name: 'parent',
          type: 'text',
          admin: {
            readOnly: true,
            components: {
              Field: '@/components/Admin/LinkCheckUrlField#LinkCheckUrlField',
            },
          },
        },
        {
          name: 'state',
          type: 'select',
          admin: {
            readOnly: true,
          },
          options: [
            { label: 'OK', value: 'OK' },
            { label: 'Broken', value: 'BROKEN' },
            { label: 'Skipped', value: 'SKIPPED' },
          ],
          required: true,
        },
        {
          name: 'status',
          type: 'number',
          admin: {
            readOnly: true,
          },
        },
        {
          name: 'failureReason',
          type: 'textarea',
          admin: {
            readOnly: true,
          },
        },
      ],
    },
    {
      name: 'warnings',
      type: 'array',
      admin: {
        description: 'Non-fatal issues such as redirects, insecure HTTP, and unexpected status codes.',
      },
      fields: [
        {
          name: 'type',
          type: 'select',
          options: [
            { label: 'Redirect', value: 'redirect' },
            { label: 'Insecure HTTP', value: 'http-insecure' },
            { label: 'Status code', value: 'status-code' },
          ],
          required: true,
        },
        {
          name: 'url',
          type: 'text',
          required: true,
        },
        {
          name: 'status',
          type: 'number',
        },
        {
          name: 'targetUrl',
          type: 'text',
          label: 'Target URL',
        },
      ],
    },
    {
      name: 'error',
      type: 'json',
    },
    {
      name: 'rawResult',
      type: 'json',
      admin: {
        hidden: true,
      },
    },
  ],
}
