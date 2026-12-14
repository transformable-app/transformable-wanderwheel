import type { Block } from 'payload'

import { link } from '@/fields/link'

export const LatestNewsBlock: Block = {
  slug: 'latestNews',
  interfaceName: 'LatestNewsBlock',
  fields: [
    {
      name: 'eyebrow',
      type: 'text',
      defaultValue: 'FROM OUR BLOG.',
      label: 'Eyebrow',
    },
    {
      name: 'title',
      type: 'text',
      defaultValue: 'Latest News',
      label: 'Title',
      required: true,
    },
    {
      name: 'description',
      type: 'textarea',
      label: 'Description',
    },
    {
      name: 'backgroundImage',
      type: 'upload',
      label: 'Background Image',
      relationTo: 'media',
    },
    {
      name: 'limit',
      type: 'number',
      label: 'Number of Posts',
      defaultValue: 7,
      min: 4,
      max: 7,
      required: true,
    },
    {
      name: 'emptyMessage',
      type: 'text',
      label: 'Empty State Message',
      defaultValue: 'No recent news is available right now. Please check back soon.',
    },
    link({
      appearances: false,
      overrides: {
        name: 'ctaLink',
        label: 'View all posts link',
        admin: {
          description: 'Optional link shown below the latest posts.',
        },
      },
    }),
  ],
  labels: {
    plural: 'Latest News Blocks',
    singular: 'Latest News Block',
  },
}
