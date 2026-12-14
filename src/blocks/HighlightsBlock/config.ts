import type { Block } from 'payload'

import { highlightsLayoutOptions } from '@/blocks/layoutOptions'
import { blockPresentationFields } from '@/fields/blockPresentationFields'

export const HighlightsBlock: Block = {
  slug: 'highlights',
  interfaceName: 'HighlightsBlock',
  fields: [
    {
      name: 'titleTop',
      type: 'text',
      label: 'Title (top line)',
      required: true,
      defaultValue: 'THE',
    },
    {
      name: 'titleBottom',
      type: 'text',
      label: 'Title (bottom line)',
      required: true,
      defaultValue: 'PARTICULARS',
    },
    {
      name: 'details',
      type: 'array',
      label: 'Left details',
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
          type: 'text',
          label: 'Value',
          required: true,
        },
      ],
    },
    {
      name: 'highlights',
      type: 'array',
      label: 'Highlight cards',
      minRows: 1,
      fields: [
        {
          name: 'backgroundImage',
          type: 'upload',
          relationTo: 'media',
          label: 'Background image',
          admin: {
            description: 'Optional background image for this highlight card',
          },
        },
        {
          name: 'title',
          type: 'text',
          label: 'Card title',
          required: true,
        },
        {
          name: 'description',
          type: 'textarea',
          label: 'Card description',
          required: true,
        },
      ],
    },
    ...blockPresentationFields(highlightsLayoutOptions),
  ],
  labels: {
    plural: 'Highlights Blocks',
    singular: 'Highlights Block',
  },
}
