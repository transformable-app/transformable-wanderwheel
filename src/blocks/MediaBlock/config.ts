import type { Block } from 'payload'

import { mediaBlockLayoutOptions } from '@/blocks/layoutOptions'
import { blockPresentationFields } from '@/fields/blockPresentationFields'

export const MediaBlock: Block = {
  slug: 'mediaBlock',
  interfaceName: 'MediaBlock',
  fields: [
    {
      name: 'media',
      type: 'upload',
      relationTo: 'media',
      required: true,
    },
    ...blockPresentationFields(mediaBlockLayoutOptions),
  ],
}
