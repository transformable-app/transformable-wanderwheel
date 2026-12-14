import type { Block } from 'payload'

type DownloadRowSiblingData = {
  downloadType?: 'media' | 'external' | null
}

export const DownloadsBlock: Block = {
  slug: 'downloads',
  interfaceName: 'DownloadsBlock',
  fields: [
    {
      name: 'downloads',
      type: 'array',
      label: 'Downloads',
      minRows: 1,
      fields: [
        {
          name: 'title',
          type: 'text',
          label: 'Title',
        },
        {
          name: 'description',
          type: 'textarea',
          label: 'Description',
        },
        {
          name: 'downloadType',
          type: 'radio',
          label: 'Download Type',
          defaultValue: 'media',
          options: [
            {
              label: 'Media File',
              value: 'media',
            },
            {
              label: 'External Link',
              value: 'external',
            },
          ],
          admin: {
            layout: 'horizontal',
          },
          required: true,
        },
        {
          type: 'row',
          fields: [
            {
              name: 'mediaFile',
              type: 'upload',
              relationTo: 'media',
              label: 'Media File',
              admin: {
                condition: (_, siblingData) => siblingData?.downloadType !== 'external',
                width: '50%',
              },
              validate: (
                value: unknown,
                { siblingData }: { siblingData?: DownloadRowSiblingData },
              ) => {
                if (siblingData?.downloadType === 'external') return true

                return value ? true : 'Media file is required for media downloads.'
              },
            },
            {
              name: 'externalUrl',
              type: 'text',
              label: 'External URL',
              admin: {
                condition: (_, siblingData) => siblingData?.downloadType === 'external',
                width: '50%',
              },
              validate: (
                value: unknown,
                { siblingData }: { siblingData?: DownloadRowSiblingData },
              ) => {
                if (siblingData?.downloadType !== 'external') return true

                return typeof value === 'string' && value.trim().length > 0
                  ? true
                  : 'External URL is required for external downloads.'
              },
            },
            {
              name: 'thumbnail',
              type: 'upload',
              relationTo: 'media',
              label: 'Optional Thumbnail',
              admin: {
                description:
                  'Used for external links and non-image files. Image downloads use the file itself as the thumbnail.',
                width: '50%',
              },
            },
          ],
        },
        {
          type: 'row',
          fields: [
            {
              name: 'linkLabel',
              type: 'text',
              label: 'Link Label',
              defaultValue: 'Download',
              admin: {
                width: '50%',
              },
            },
            {
              name: 'openInNewTab',
              type: 'checkbox',
              label: 'Open in new tab',
              defaultValue: true,
              admin: {
                width: '50%',
              },
            },
          ],
        },
      ],
    },
    {
      name: 'bulkUploadDownloads',
      type: 'ui',
      admin: {
        components: {
          Field: '@/components/Admin/DownloadsBulkUploadField',
        },
      },
    },
    {
      name: 'columns',
      type: 'select',
      label: 'Number of Columns',
      defaultValue: '3',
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
          label: '3 Columns',
          value: '3',
        },
        {
          label: '4 Columns',
          value: '4',
        },
      ],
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
  admin: {
    components: {
      Block: '@/components/Admin/DownloadsBlockPreview',
    },
  },
  labels: {
    plural: 'Downloads Blocks',
    singular: 'Downloads Block',
  },
}
