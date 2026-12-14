import type { Block } from 'payload'

import { quoteLayoutOptions } from '@/blocks/layoutOptions'
import { blockPresentationFields } from '@/fields/blockPresentationFields'

import {
  FixedToolbarFeature,
  HeadingFeature,
  HorizontalRuleFeature,
  InlineToolbarFeature,
  lexicalEditor,
} from '@payloadcms/richtext-lexical'

export const QuoteBlock: Block = {
  slug: 'quote',
  interfaceName: 'QuoteBlock',
  fields: [
    {
      name: 'quote',
      type: 'richText',
      label: 'Quote',
      required: true,
      editor: lexicalEditor({
        features: ({ rootFeatures }) => {
          return [
            ...rootFeatures,
            HeadingFeature({ enabledHeadingSizes: ['h2', 'h3', 'h4'] }),
            HorizontalRuleFeature(),
            FixedToolbarFeature(),
            InlineToolbarFeature(),
          ]
        },
      }),
    },
    {
      name: 'author',
      type: 'text',
      label: 'Author Name',
    },
    {
      name: 'role',
      type: 'text',
      label: 'Role',
    },
    {
      name: 'company',
      type: 'text',
      label: 'Company',
    },
    {
      name: 'image',
      type: 'upload',
      relationTo: 'media',
      label: 'Author Image',
    },
    ...blockPresentationFields(quoteLayoutOptions),
  ],
  labels: {
    plural: 'Quotes',
    singular: 'Quote',
  },
}

