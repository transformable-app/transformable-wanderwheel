import type { Block } from 'payload'

import { tabsLayoutOptions } from '@/blocks/layoutOptions'
import { blockPresentationFields } from '@/fields/blockPresentationFields'

import {
  FixedToolbarFeature,
  HeadingFeature,
  HorizontalRuleFeature,
  InlineToolbarFeature,
  lexicalEditor,
} from '@payloadcms/richtext-lexical'

export const TabsBlock: Block = {
  slug: 'tabs',
  interfaceName: 'TabsBlock',
  fields: [
    {
      name: 'heading',
      type: 'text',
      label: 'Heading',
      required: true,
      admin: {
        description: 'Primary heading line (e.g. "FIRST IMPRESSIONS ARE").',
      },
    },
    {
      name: 'highlightedHeading',
      type: 'text',
      label: 'Highlighted heading',
      required: true,
      admin: {
        description: 'Accent heading line (e.g. "94% DESIGN RELATED").',
      },
    },
    {
      name: 'items',
      type: 'array',
      label: 'Tab Items',
      minRows: 1,
      fields: [
        {
          name: 'title',
          type: 'text',
          label: 'Tab title',
          required: true,
        },
        {
          name: 'summary',
          type: 'text',
          label: 'Summary',
          admin: {
            description: 'Optional short supporting text shown in the active tab card.',
          },
        },
        {
          name: 'content',
          type: 'richText',
          label: 'Content',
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
      ],
    },
    {
      name: 'defaultTab',
      type: 'text',
      label: 'Default Tab',
      admin: {
        description: 'ID of the tab to show by default (leave empty for first tab)',
      },
    },
    ...blockPresentationFields(tabsLayoutOptions),
  ],
  admin: {
    components: {
      Block: '@/components/Admin/TabsBlockPreview',
    },
  },
  labels: {
    plural: 'Tabs Sections',
    singular: 'Tabs Section',
  },
}
