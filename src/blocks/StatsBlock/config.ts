import type { Block } from 'payload'

import { statsLayoutOptions } from '@/blocks/layoutOptions'
import { blockPresentationFields } from '@/fields/blockPresentationFields'

export const StatsBlock: Block = {
  slug: 'stats',
  interfaceName: 'StatsBlock',
  fields: [
    {
      name: 'items',
      type: 'array',
      label: 'Statistics',
      minRows: 1,
      fields: [
        {
          name: 'label',
          type: 'text',
          label: 'Label',
          required: true,
        },
        {
          name: 'value',
          type: 'number',
          label: 'Value',
          required: true,
        },
        {
          name: 'description',
          type: 'text',
          label: 'Description',
        },
        {
          name: 'icon',
          type: 'text',
          label: 'Icon (emoji or text)',
          admin: {
            description: 'Optional emoji or icon text to display',
          },
        },
      ],
    },
    ...blockPresentationFields(statsLayoutOptions),
  ],
  admin: {
    components: {
      Block: '@/components/Admin/StatsBlockPreview',
    },
  },
  labels: {
    plural: 'Stats',
    singular: 'Stats',
  },
}

