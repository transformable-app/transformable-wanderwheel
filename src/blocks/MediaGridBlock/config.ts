import type { Block } from 'payload'

import { link } from '@/fields/link'

export const MediaGridBlock: Block = {
  slug: 'mediaGrid',
  interfaceName: 'MediaGridBlock',
  fields: [
    {
      name: 'items',
      type: 'array',
      label: 'Media Items',
      labels: {
        singular: 'Media Item',
        plural: 'Media Items',
      },
      minRows: 1,
      fields: [
        {
          name: 'media',
          type: 'upload',
          relationTo: 'media',
          required: true,
        },
        {
          name: 'columns',
          type: 'select',
          label: 'Columns',
          defaultValue: '1',
          required: true,
          admin: {
            description:
              'Controls how many of the 3 grid columns this item spans. Use 3 for full width.',
          },
          options: [
            {
              label: '1 Column',
              value: '1',
            },
            {
              label: '2 Columns',
              value: '2',
            },
            {
              label: 'Full Width',
              value: '3',
            },
          ],
        },
        {
          name: 'caption',
          type: 'text',
          label: 'Caption',
        },
        {
          name: 'behavior',
          type: 'select',
          label: 'Click Behavior',
          defaultValue: 'none',
          required: true,
          options: [
            {
              label: 'None',
              value: 'none',
            },
            {
              label: 'Link',
              value: 'link',
            },
            {
              label: 'Lightbox',
              value: 'lightbox',
            },
          ],
        },
        link({
          appearances: false,
          disableLabel: true,
          overrides: {
            admin: {
              condition: (_, siblingData) => siblingData?.behavior === 'link',
              description: 'Used when click behavior is set to Link.',
              hideGutter: true,
            },
          },
        }),
      ],
    },
    {
      name: 'bulkUploadItems',
      type: 'ui',
      admin: {
        components: {
          Field: '@/components/Admin/MediaGridBulkUploadField',
        },
      },
    },
    {
      name: 'gap',
      type: 'select',
      label: 'Gap Size',
      defaultValue: 'md',
      options: [
        {
          label: 'Small',
          value: 'sm',
        },
        {
          label: 'Medium',
          value: 'md',
        },
        {
          label: 'Large',
          value: 'lg',
        },
      ],
    },
    {
      name: 'aspectRatio',
      type: 'select',
      label: 'Image Aspect Ratio',
      defaultValue: 'landscape',
      options: [
        {
          label: 'Square',
          value: 'square',
        },
        {
          label: 'Landscape',
          value: 'landscape',
        },
        {
          label: 'Portrait',
          value: 'portrait',
        },
      ],
    },
    {
      name: 'width',
      type: 'select',
      label: 'Width',
      defaultValue: 'content',
      options: [
        {
          label: 'Content Width',
          value: 'content',
        },
        {
          label: 'Full Width',
          value: 'full',
        },
      ],
    },
  ],
  labels: {
    singular: 'Media Grid',
    plural: 'Media Grids',
  },
}
