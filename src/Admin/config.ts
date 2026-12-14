import type { GlobalConfig } from 'payload'

import { defaultLexical } from '@/fields/defaultLexical'
import {
  authenticatedAndNotContentManager,
  publicReadUnlessContentManager,
  userHasRestrictedManagerRole,
} from '@/access/contentManagerRestrictions'

import { revalidateAdmin } from './hooks/revalidateAdmin'

export const Admin: GlobalConfig = {
  slug: 'admin-settings',
  label: 'Admin',
  admin: {
    description: 'Branding and content for the Payload admin panel (icon, login screen).',
    group: 'System',
    hidden: ({ user }) => Boolean(user && userHasRestrictedManagerRole(user)),
  },
  access: {
    read: publicReadUnlessContentManager,
    update: authenticatedAndNotContentManager,
  },
  hooks: {
    afterChange: [revalidateAdmin],
  },
  fields: [
    {
      type: 'collapsible',
      label: 'Business profile sync',
      admin: {
        initCollapsed: true,
        description:
          'Optional overrides for scheduled business profile syncing. Leave set to env/defaults unless a scraper setting needs a runtime hotfix.',
      },
      fields: [
        {
          name: 'businessProfileSync',
          type: 'group',
          fields: [
            {
              name: 'enabledOverride',
              label: 'Enabled override',
              type: 'select',
              defaultValue: 'env',
              options: [
                { label: 'Use env var (BUSINESS_PROFILE_SYNC_ENABLED)', value: 'env' },
                { label: 'Enabled', value: 'true' },
                { label: 'Disabled', value: 'false' },
              ],
            },
            {
              name: 'fetchTransportOverride',
              label: 'Fetch transport override',
              type: 'select',
              defaultValue: 'env',
              options: [
                { label: 'Use env var (BUSINESS_PROFILE_FETCH_TRANSPORT)', value: 'env' },
                { label: 'Firecrawl', value: 'firecrawl' },
                { label: 'Direct', value: 'direct' },
              ],
            },
            {
              name: 'googleCookie',
              label: 'Google Maps cookie header override',
              type: 'textarea',
              access: {
                read: ({ req: { user } }) => Boolean(user),
              },
              admin: {
                description:
                  'Optional Cookie header value used when scraping Google Maps through Firecrawl. Treat this as a secret.',
                rows: 6,
              },
            },
            {
              name: 'firecrawlTimeoutMs',
              label: 'Firecrawl scrape timeout override (ms)',
              type: 'number',
              min: 5000,
              max: 900000,
              admin: {
                description:
                  'How long Firecrawl may spend scraping before abandoning the request. Leave empty to use BUSINESS_PROFILE_FIRECRAWL_TIMEOUT_MS or the default.',
              },
            },
            {
              name: 'firecrawlWaitForMs',
              label: 'Firecrawl wait override (ms)',
              type: 'number',
              min: 0,
              max: 60000,
              admin: {
                description:
                  'Additional page-load wait sent to Firecrawl before reading the page. Review panes use at least 60000 ms when available.',
              },
            },
            {
              name: 'scrapeRequestDelayMs',
              label: 'Scrape request delay override (ms)',
              type: 'number',
              min: 0,
              admin: {
                description:
                  'Delay between Firecrawl scrape request starts. Leave empty to use BUSINESS_PROFILE_SCRAPE_REQUEST_DELAY_MS or the 30000 ms default.',
              },
            },
            {
              name: 'logRawHtmlOverride',
              label: 'Log raw Firecrawl HTML',
              type: 'select',
              defaultValue: 'env',
              options: [
                { label: 'Use env var (BUSINESS_PROFILE_LOG_RAW_HTML)', value: 'env' },
                { label: 'Enabled', value: 'true' },
                { label: 'Disabled', value: 'false' },
              ],
              admin: {
                description:
                  'Writes raw Firecrawl HTML and metadata sidecars to docs/business-profile-firecrawl for parser debugging.',
              },
            },
            {
              name: 'maxProfilesPerRun',
              label: 'Max profiles per run',
              type: 'number',
              min: 1,
              admin: {
                description: 'Optional cap for scheduled sync batches.',
              },
            },
            {
              name: 'maxPhotosPerProfile',
              label: 'Max photos per profile',
              type: 'number',
              min: 0,
            },
            {
              name: 'maxReviewsPerProfile',
              label: 'Max reviews per profile',
              type: 'number',
              min: 0,
            },
          ],
        },
      ],
    },
    {
      type: 'collapsible',
      label: 'Admin panel icon',
      admin: {
        initCollapsed: false,
        description:
          'Icon shown in the top-left of the admin panel (nav bar). Use a square SVG or image for best results.',
      },
      fields: [
        {
          name: 'adminIcon',
          type: 'upload',
          relationTo: 'media',
          admin: {
            description:
              'Upload an SVG or image. If not set, the default Payload icon is used. This image is shown in the admin nav (top-left) and as the browser tab favicon.',
          },
        },
      ],
    },
    {
      type: 'collapsible',
      label: 'Login screen',
      admin: {
        initCollapsed: false,
        description: 'Logo, brand and welcome message shown on the admin login page.',
      },
      fields: [
        {
          name: 'loginLogo',
          type: 'upload',
          relationTo: 'media',
          admin: {
            description:
              'Logo shown on the login screen (e.g. full company logo). Separate from the small admin nav icon. If not set, the default Payload logo is used.',
          },
        },
        {
          name: 'loginWelcomeContent',
          type: 'richText',
          editor: defaultLexical,
          admin: {
            description: 'Welcome message or instructions shown above the login form.',
          },
        },
      ],
    },
    {
      type: 'collapsible',
      label: 'Dashboard welcome banner',
      admin: {
        initCollapsed: false,
        description: 'Content and colors for the welcome banner on the dashboard.',
      },
      fields: [
        {
          name: 'dashboardBannerExtraContent',
          type: 'richText',
          editor: defaultLexical,
          admin: {
            description:
              'Additional content shown below the welcome line, still inside the banner.',
          },
        },
      ],
    },
    {
      type: 'collapsible',
      label: 'Dashboard welcome banner colors',
      admin: {
        initCollapsed: true,
        description:
          'Optional color overrides for the "Welcome to your CMS dashboard" banner. Leave empty to use the default orange theme. Use hex codes (e.g. #fff7ed).',
      },
      fields: [
        {
          name: 'bannerBg',
          type: 'text',
          admin: { description: 'Background (light mode).' },
        },
        {
          name: 'bannerText',
          type: 'text',
          admin: { description: 'Text color (light mode).' },
        },
        {
          name: 'bannerLink',
          type: 'text',
          admin: { description: 'Link color (light mode).' },
        },
        {
          name: 'bannerBgDark',
          type: 'text',
          admin: { description: 'Background (dark mode).' },
        },
        {
          name: 'bannerTextDark',
          type: 'text',
          admin: { description: 'Text color (dark mode).' },
        },
        {
          name: 'bannerLinkDark',
          type: 'text',
          admin: { description: 'Link color (dark mode).' },
        },
      ],
    },
  ],
}
