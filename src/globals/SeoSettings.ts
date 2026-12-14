import type { GlobalConfig } from 'payload'

import { adminOnly } from '@/access/adminOnly'
import { checkRole } from '@/access/utilities'

export const SeoSettings: GlobalConfig = {
  slug: 'seo-settings',
  label: 'SEO Settings',
  admin: {
    description: 'Firecrawl, PageSpeed API, and scan configuration.',
    group: 'System',
    hidden: ({ user }) => !checkRole(['Admin'], user),
  },
  access: {
    read: adminOnly,
    update: adminOnly,
  },
  fields: [
    {
      type: 'collapsible',
      label: 'Firecrawl Configuration',
      admin: {
        initCollapsed: false,
        description: 'Settings for the self-hosted Firecrawl instance.',
      },
      fields: [
        {
          name: 'firecrawlUrl',
          type: 'text',
          required: true,
          admin: {
            description: 'Self-hosted Firecrawl endpoint, e.g. http://firecrawl:3002',
          },
        },
        {
          name: 'firecrawlApiKey',
          type: 'text',
          admin: {
            description: 'API key for Firecrawl (leave empty if not required).',
          },
        },
      ],
    },
    {
      type: 'collapsible',
      label: 'Google PageSpeed API',
      admin: {
        initCollapsed: true,
        description: 'Optional API key for Google PageSpeed Insights API v5.',
      },
      fields: [
        {
          name: 'googlePagespeedApiKey',
          type: 'text',
          admin: {
            description:
              'Google Cloud API key for PageSpeed Insights. Recommended for production to avoid rate limits.',
          },
        },
      ],
    },
    {
      type: 'collapsible',
      label: 'Browserless Homepage Screenshot',
      admin: {
        initCollapsed: true,
        description: 'Optional Browserless service used to capture one recognizable homepage image per report run.',
      },
      fields: [
        {
          name: 'browserlessUrl',
          type: 'text',
          admin: {
            description: 'Browserless host, e.g. http://browserless:3000 or http://100.97.203.64:3004',
          },
        },
        {
          name: 'browserlessToken',
          type: 'text',
          admin: {
            description: 'Browserless token (leave empty if token authentication is disabled).',
          },
        },
        {
          name: 'browserlessHomepageScreenshotEnabled',
          type: 'checkbox',
          defaultValue: true,
          admin: {
            description: 'Capture one 1440×900 full-page homepage screenshot for each report run.',
          },
        },
      ],
    },
    {
      type: 'collapsible',
      label: 'Scan Behavior',
      admin: {
        initCollapsed: true,
        description: 'Concurrency, viewport, and page limits for scans.',
      },
      fields: [
        {
          name: 'scanConcurrency',
          type: 'number',
          min: 1,
          max: 20,
          defaultValue: 3,
          admin: {
            description: 'Number of concurrent page scrapes.',
          },
        },
        {
          name: 'scanMobile',
          type: 'checkbox',
          defaultValue: true,
          admin: {
            description: 'Use mobile viewport for PageSpeed Insights analysis.',
          },
        },
        {
          name: 'screenshotEnabled',
          type: 'checkbox',
          defaultValue: true,
          admin: {
            description: 'Capture full-page screenshots via Firecrawl.',
          },
        },
        {
          name: 'maxPagesPerScan',
          type: 'number',
          min: 1,
          max: 10000,
          defaultValue: 500,
          admin: {
            description: 'Maximum number of pages to scan in one job.',
          },
        },
      ],
    },
    {
      type: 'collapsible',
      label: 'URL Filtering',
      admin: {
        initCollapsed: true,
        description: 'Regex patterns to include or exclude during URL discovery.',
      },
      fields: [
        {
          name: 'includedPaths',
          type: 'array',
          label: 'Included Paths',
          admin: {
            description: 'Regex patterns to include. Leave empty to scan all paths.',
            initCollapsed: true,
          },
          fields: [
            {
              name: 'pattern',
              type: 'text',
              required: true,
              admin: {
                description: 'Regex pattern, e.g. "blog/.*"',
              },
            },
          ],
        },
        {
          name: 'excludedPaths',
          type: 'array',
          label: 'Excluded Paths',
          admin: {
            description: 'Regex patterns to exclude, e.g. "admin/.*"',
            initCollapsed: true,
          },
          fields: [
            {
              name: 'pattern',
              type: 'text',
              required: true,
              admin: {
                description: 'Regex pattern, e.g. "admin/.*"',
              },
            },
          ],
        },
      ],
    },
    {
      type: 'collapsible',
      label: 'Scheduling',
      admin: {
        initCollapsed: true,
        description: 'Automated scan schedule.',
      },
      fields: [
        {
          name: 'scanInterval',
          type: 'select',
          options: [
            { label: 'Disabled', value: 'disabled' },
            { label: 'Daily', value: 'daily' },
            { label: 'Weekly', value: 'weekly' },
            { label: 'Monthly', value: 'monthly' },
          ],
          defaultValue: 'disabled',
          admin: {
            description: 'Schedule for automatic site scans.',
          },
        },
        {
          name: 'lastScheduledRun',
          type: 'date',
          admin: {
            description: 'Timestamp of the last scheduled scan.',
            readOnly: true,
          },
        },
      ],
    },
    {
      type: 'collapsible',
      label: 'Report Retention',
      admin: {
        initCollapsed: true,
        description: 'Controls how old reports are managed.',
      },
      fields: [
        {
          name: 'keepAllReports',
          type: 'checkbox',
          defaultValue: true,
          admin: {
            description: 'If enabled, reports are never auto-deleted. If disabled, oldest reports are deleted when maxReports is exceeded.',
          },
        },
        {
          name: 'maxReports',
          type: 'number',
          min: 1,
          defaultValue: 0,
          admin: {
            description: 'Maximum number of reports to keep (only used when keepAllReports is disabled).',
            condition: (_, siblingData) => !siblingData?.keepAllReports,
          },
        },
      ],
    },
    {
      type: 'collapsible',
      label: 'SEO Governance',
      admin: {
        initCollapsed: true,
        description: 'Controls which public content is audited and how editorial opportunities are prioritized.',
      },
      fields: [
        {
          name: 'enabledCollections',
          type: 'select',
          hasMany: true,
          defaultValue: ['pages', 'posts'],
          options: [
            { label: 'Pages', value: 'pages' },
            { label: 'Posts', value: 'posts' },
          ],
          admin: { description: 'Published collections included in the CMS/sitemap reconciliation.' },
        },
        {
          name: 'analysisLanguage',
          type: 'select',
          defaultValue: 'en',
          options: [
            { label: 'English', value: 'en' },
            { label: 'Do not run language-specific checks', value: 'none' },
          ],
        },
        {
          name: 'staleContentDays',
          type: 'number',
          min: 30,
          defaultValue: 180,
          admin: { description: 'Age after which cornerstone content receives a freshness opportunity.' },
        },
        {
          name: 'cornerstoneMinInboundLinks',
          type: 'number',
          min: 0,
          defaultValue: 2,
          admin: { description: 'Minimum internal inbound links expected for cornerstone content.' },
        },
        {
          name: 'strictPublishingChecks',
          type: 'checkbox',
          defaultValue: false,
          admin: { description: 'Block publishing when the SEO title or meta description is missing.' },
        },
      ],
    },
    {
      type: 'collapsible',
      label: 'External Integrations',
      admin: {
        initCollapsed: true,
        description: 'Enable integrations whose credentials are supplied through environment-managed services.',
      },
      fields: [
        {
          name: 'searchConsoleEnabled',
          type: 'checkbox',
          defaultValue: false,
          admin: { description: 'Reserved for Search Console ingestion. Credentials are not stored in this global.' },
        },
        {
          name: 'searchConsoleSiteUrl',
          type: 'text',
          admin: {
            description: 'Verified Search Console property URL.',
            condition: (_, siblingData) => Boolean(siblingData?.searchConsoleEnabled),
          },
        },
        {
          name: 'indexNowEnabled',
          type: 'checkbox',
          defaultValue: false,
          admin: { description: 'Enable future IndexNow notifications after a provider key is configured.' },
        },
        {
          name: 'aiSummaryEnabled',
          type: 'checkbox',
          defaultValue: false,
          admin: { description: 'Generate an optional AI narrative for SEO evaluations. The provider URL and key remain environment-managed.' },
        },
        {
          name: 'aiSummaryModel',
          type: 'text',
          defaultValue: 'gpt-5-mini',
          admin: { condition: (_, siblingData) => Boolean(siblingData?.aiSummaryEnabled), description: 'Model name sent to the OpenAI-compatible provider.' },
        },
      ],
    },
    {
      type: 'collapsible',
      label: 'Link Checking',
      admin: {
        initCollapsed: true,
        description: 'Options for broken link detection during SEO scans.',
      },
      fields: [
        {
          name: 'linkCheckConcurrency',
          type: 'number',
          min: 1,
          max: 20,
          defaultValue: 1,
          admin: {
            description: 'Number of concurrent link requests per page.',
          },
        },
        {
          name: 'linkCheckTimeout',
          type: 'number',
          min: 1000,
          max: 60000,
          defaultValue: 5000,
          admin: {
            description: 'Timeout in milliseconds for each link request.',
          },
        },
        {
          name: 'linkCheckRetryErrors',
          type: 'checkbox',
          defaultValue: true,
          admin: {
            description: 'Retry failed link requests automatically.',
          },
        },
        {
          name: 'linkCheckRetryCount',
          type: 'number',
          min: 1,
          max: 5,
          defaultValue: 2,
          admin: {
            description: 'Number of retries for failed link requests.',
            condition: (_, siblingData) => siblingData?.linkCheckRetryErrors,
          },
        },
        {
          name: 'linkSkipPatterns',
          type: 'array',
          label: 'Skip Patterns',
          admin: {
            description: 'Regex patterns for links to skip during checking.',
            initCollapsed: true,
          },
          fields: [
            {
              name: 'pattern',
              type: 'text',
              required: true,
              admin: {
                description: 'Regex pattern to skip, e.g. "example\\.com/.*"',
              },
            },
          ],
        },
        {
          name: 'linkHeaders',
          type: 'array',
          label: 'Custom Headers',
          admin: {
            description: 'Custom headers to include in link check requests.',
            initCollapsed: true,
          },
          fields: [
            {
              name: 'key',
              type: 'text',
              required: true,
              admin: {
                description: 'Header name, e.g. "Authorization"',
              },
            },
            {
              name: 'value',
              type: 'text',
              required: true,
              admin: {
                description: 'Header value',
              },
            },
          ],
        },
      ],
    },
  ],
}
