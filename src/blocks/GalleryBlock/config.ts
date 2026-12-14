import type { Block } from 'payload'

import { galleryLayoutOptions } from '@/blocks/layoutOptions'
import { blockPresentationFields } from '@/fields/blockPresentationFields'

export const GalleryBlock: Block = {
  slug: 'gallery',
  interfaceName: 'GalleryBlock',
  fields: [
    {
      name: 'images',
      type: 'array',
      label: 'Images',
      minRows: 1,
      fields: [
        {
          name: 'image',
          type: 'upload',
          relationTo: 'media',
          label: 'Image',
          required: true,
        },
        {
          name: 'featured',
          type: 'checkbox',
          label: 'Featured (large image)',
          defaultValue: false,
        },
        {
          name: 'caption',
          type: 'text',
          label: 'Caption',
        },
      ],
    },
    {
      name: 'lightbox',
      type: 'checkbox',
      label: 'Enable Lightbox',
      defaultValue: false,
    },
    ...blockPresentationFields(galleryLayoutOptions),
  ],
  admin: {
    components: {
      Block: '@/components/Admin/GalleryBlockPreview',
    },
  },
  labels: {
    plural: 'Galleries',
    singular: 'Gallery',
  },
}
