import type { GlobalConfig } from 'payload'

import { link } from '@/fields/link'
import {
  authenticatedAndNotContentManager,
  publicReadUnlessContentManager,
  userHasRestrictedManagerRole,
} from '@/access/contentManagerRestrictions'
import { revalidateFooter } from './hooks/revalidateFooter'

export const Footer: GlobalConfig = {
  slug: 'footer',
  admin: {
    hidden: ({ user }) => Boolean(user && userHasRestrictedManagerRole(user)),
  },
  access: {
    read: publicReadUnlessContentManager,
    update: authenticatedAndNotContentManager,
  },
  fields: [
    {
      name: 'brandName',
      type: 'text',
      admin: {
        description: 'Optional site name used for page titles and Open Graph metadata.',
      },
    },
    {
      name: 'brandDescription',
      type: 'textarea',
      admin: {
        description: 'Optional site description used as a metadata fallback.',
      },
    },
    {
      name: 'logo',
      type: 'upload',
      relationTo: 'media',
      admin: {
        description: 'Logo displayed in the footer. If not set, the default Payload logo will be used.',
      },
    },
    {
      name: 'jsonLd',
      type: 'code',
      admin: {
        description: 'JSON-LD structured data for SEO.',
        language: 'json',
      },
    },
    {
      type: 'collapsible',
      label: 'Dittofeed tracking',
      admin: {
        description: 'Optional sitewide Dittofeed page-view tracking.',
        initCollapsed: true,
      },
      fields: [
        {
          name: 'dittofeedTracking',
          type: 'group',
          fields: [
            {
              name: 'enabled',
              type: 'checkbox',
              label: 'Enable Dittofeed tracking',
            },
            {
              name: 'trackPageViews',
              type: 'checkbox',
              admin: {
                condition: (_, siblingData) => Boolean(siblingData?.enabled),
              },
              defaultValue: true,
              label: 'Track every page view',
            },
            {
              name: 'pageEventName',
              type: 'text',
              admin: {
                condition: (_, siblingData) => Boolean(siblingData?.enabled),
              },
              defaultValue: 'Page Viewed',
              label: 'Page event name',
            },
            {
              name: 'includeSearchParams',
              type: 'checkbox',
              admin: {
                condition: (_, siblingData) => Boolean(siblingData?.enabled),
              },
              label: 'Include query strings in tracked URLs',
            },
            {
              name: 'requireConsent',
              type: 'checkbox',
              admin: {
                condition: (_, siblingData) => Boolean(siblingData?.enabled),
                description:
                  'Only tracks when localStorage.dittofeed_tracking_consent is set to true.',
              },
              label: 'Require tracking consent flag',
            },
            {
              name: 'properties',
              type: 'array',
              admin: {
                condition: (_, siblingData) => Boolean(siblingData?.enabled),
                description: 'Optional static properties sent with each page event.',
                initCollapsed: true,
              },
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
                },
              ],
              label: 'Page event properties',
            },
          ],
        },
      ],
    },
    {
      name: 'navItems',
      type: 'array',
      fields: [
        link({
          appearances: false,
        }),
      ],
      maxRows: 6,
      admin: {
        initCollapsed: true,
        components: {
          RowLabel: '@/Footer/RowLabel#RowLabel',
        },
      },
    },
    {
      name: 'socialIcons',
      type: 'array',
      fields: [
        {
          name: 'platform',
          type: 'select',
          required: true,
          options: [
            { label: 'Facebook', value: 'facebook' },
            { label: 'Twitter', value: 'twitter' },
            { label: 'Instagram', value: 'instagram' },
            { label: 'LinkedIn', value: 'linkedin' },
            { label: 'YouTube', value: 'youtube' },
            { label: 'GitHub', value: 'github' },
            { label: 'TikTok', value: 'tiktok' },
            { label: 'Pinterest', value: 'pinterest' },
            { label: 'Snapchat', value: 'snapchat' },
            { label: 'Discord', value: 'discord' },
            { label: 'Email', value: 'email' },
            { label: 'Website', value: 'website' },
          ],
        },
        {
          name: 'url',
          type: 'text',
          required: true,
          admin: {
            description: 'Full URL to the social media profile or page.',
          },
        },
        {
          name: 'newTab',
          type: 'checkbox',
          defaultValue: true,
          label: 'Open in new tab',
        },
      ],
      maxRows: 10,
      admin: {
        initCollapsed: true,
        description: 'Social media icons with links to display in the footer.',
      },
    },
  ],
  hooks: {
    afterChange: [revalidateFooter],
  },
}
