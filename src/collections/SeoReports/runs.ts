import type { CollectionConfig } from 'payload'

import {
  adminAuthenticatedAndNotContentManager,
  authenticatedAndNotContentManager,
} from '@/access/contentManagerRestrictions'
import { cleanupSeoRunChildren } from './hooks/cleanupRunChildren'
import { applyRunRetention } from './hooks/applyRunRetention'

export const SeoReportRuns: CollectionConfig<'seo-report-runs'> = {
  slug: 'seo-report-runs',
  hooks: {
    afterChange: [applyRunRetention],
    afterDelete: [cleanupSeoRunChildren],
  },
  labels: {
    singular: 'SEO Report Run',
    plural: 'SEO Report Runs',
  },
  access: {
    admin: adminAuthenticatedAndNotContentManager,
    create: authenticatedAndNotContentManager,
    delete: authenticatedAndNotContentManager,
    read: authenticatedAndNotContentManager,
    update: authenticatedAndNotContentManager,
  },
  admin: {
    defaultColumns: ['report', 'status', 'successfulScans', 'failedScans', 'startedAt'],
    group: 'System',
    useAsTitle: 'id',
  },
  fields: [
    {
      name: 'report',
      type: 'relationship',
      index: true,
      relationTo: 'seo-reports',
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
        { label: 'Completed', value: 'completed' },
        { label: 'Failed', value: 'failed' },
        { label: 'Errored', value: 'errored' },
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
      admin: {
        description: 'URLs discovered at scan time.',
      },
    },
    {
      type: 'row',
      fields: [
        {
          name: 'successfulScans',
          type: 'number',
          defaultValue: 0,
        },
        {
          name: 'failedScans',
          type: 'number',
          defaultValue: 0,
        },
      ],
    },
    {
      name: 'pages',
      type: 'array',
      label: 'Page Scan Results',
      admin: {
        initCollapsed: true,
      },
      fields: [
        {
          name: 'url',
          type: 'text',
          required: true,
          label: 'URL',
        },
        {
          name: 'status',
          type: 'select',
          options: [
            { label: 'Passed', value: 'passed' },
            { label: 'Warning', value: 'warning' },
            { label: 'Critical', value: 'critical' },
            { label: 'Error', value: 'error' },
          ],
          label: 'Overall Status',
          admin: {
            readOnly: true,
          },
        },
        {
          name: 'statusCode',
          type: 'number',
          label: 'HTTP Status',
          admin: {
            readOnly: true,
          },
        },
        {
          name: 'lcp',
          type: 'text',
          label: 'LCP',
          admin: {
            readOnly: true,
          },
        },
        {
          name: 'fcP',
          type: 'text',
          label: 'FCP',
          admin: {
            readOnly: true,
          },
        },
        {
          name: 'inp',
          type: 'text',
          label: 'INP',
          admin: {
            readOnly: true,
          },
        },
        {
          name: 'cls',
          type: 'number',
          label: 'CLS',
          admin: {
            readOnly: true,
          },
        },
        {
          name: 'performanceScore',
          type: 'number',
          label: 'Performance Score',
          min: 0,
          max: 100,
          admin: {
            readOnly: true,
          },
        },
        {
          name: 'titleTag',
          type: 'text',
          label: 'Title Tag',
          admin: {
            readOnly: true,
          },
        },
        {
          name: 'metaDescription',
          type: 'text',
          label: 'Meta Description',
          admin: {
            readOnly: true,
          },
        },
        {
          name: 'h1Count',
          type: 'number',
          label: 'H1 Count',
          admin: {
            readOnly: true,
          },
        },
        {
          name: 'wordCount',
          type: 'number',
          label: 'Word Count',
          admin: {
            readOnly: true,
          },
        },
        {
          name: 'imageCount',
          type: 'number',
          label: 'Images',
          admin: {
            readOnly: true,
          },
        },
        {
          name: 'internalLinkCount',
          type: 'number',
          label: 'Internal Links',
          admin: {
            readOnly: true,
          },
        },
        {
          name: 'externalLinkCount',
          type: 'number',
          label: 'External Links',
          admin: {
            readOnly: true,
          },
        },
        {
          name: 'hasSchemaOrg',
          type: 'checkbox',
          label: 'Has Schema.org',
          admin: {
            readOnly: true,
          },
        },
        {
          name: 'indexable',
          type: 'checkbox',
          label: 'Indexable',
          admin: {
            readOnly: true,
          },
        },
        {
          name: 'issues',
          type: 'array',
          label: 'Issues',
          admin: {
            initCollapsed: true,
            readOnly: true,
          },
          fields: [
            {
              name: 'severity',
              type: 'select',
              options: [
                { label: 'Critical', value: 'critical' },
                { label: 'Warning', value: 'warning' },
                { label: 'Info', value: 'info' },
              ],
              label: 'Severity',
            },
            {
              name: 'type',
              type: 'text',
              label: 'Type',
            },
            {
              name: 'message',
              type: 'text',
              label: 'Message',
            },
            {
              name: 'suggestion',
              type: 'text',
              label: 'Suggestion',
            },
          ],
        },
        {
          name: 'screenshot',
          type: 'upload',
          relationTo: 'media',
          label: 'Screenshot',
          admin: {
            readOnly: true,
          },
        },
        {
          name: 'scannedAt',
          type: 'date',
          label: 'Scanned At',
          admin: {
            readOnly: true,
          },
        },
      ],
    },
    {
      name: 'error',
      type: 'json',
    },
    {
      name: 'homepageScreenshot',
      type: 'upload',
      relationTo: 'media',
      admin: {
        readOnly: true,
        description: 'The screenshot captured for the report homepage, when available.',
      },
    },
    { name: 'evaluation', type: 'json', admin: { readOnly: true, description: 'Deterministic quick SEO evaluation for this run.' } },
    { name: 'aiSummary', type: 'json', admin: { readOnly: true, description: 'Optional AI-assisted narrative generated from the deterministic evaluation.' } },
    { name: 'emailDelivery', type: 'json', admin: { readOnly: true, description: 'SEO report email delivery counts for this run.' } },
  ],
}
