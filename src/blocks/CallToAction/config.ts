import type { Block } from 'payload'

import {
  FixedToolbarFeature,
  HeadingFeature,
  HorizontalRuleFeature,
  InlineToolbarFeature,
  lexicalEditor,
} from '@payloadcms/richtext-lexical'

import { callToActionLayoutOptions } from '@/blocks/layoutOptions'
import { blockPresentationFields } from '@/fields/blockPresentationFields'
import { linkGroup } from '@/fields/linkGroup'

export const CallToAction: Block = {
  slug: 'cta',
  interfaceName: 'CallToActionBlock',
  fields: [
    {
      name: 'preHeading',
      type: 'text',
      label: 'Pre-heading',
      admin: {
        description: 'Small uppercase text above the headline (e.g. "TRUST THE PROCESS").',
      },
    },
    {
      name: 'heading',
      type: 'text',
      label: 'Heading (line 1)',
      required: true,
      admin: {
        description: 'Primary headline text on the first line (e.g. "DESIGN TO").',
      },
    },
    {
      name: 'headingAccent',
      type: 'text',
      label: 'Heading (line 2 / accent)',
      required: true,
      admin: {
        description: 'Second line of the headline (e.g. "DEVELOPMENT").',
      },
    },
    {
      name: 'description',
      type: 'richText',
      label: 'Description',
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
      admin: {
        description: 'Right-column copy. You can add one or two paragraphs.',
      },
    },
    {
      name: 'backgroundImage',
      type: 'upload',
      relationTo: 'media',
      label: 'Background image',
      admin: {
        description: 'Optional. If not set, a solid orange background is used.',
      },
    },
    linkGroup({
      appearances: ['default', 'outline'],
      overrides: {
        maxRows: 2,
      },
    }),
    ...blockPresentationFields(callToActionLayoutOptions),
  ],
  labels: {
    plural: 'Calls to Action',
    singular: 'Call to Action',
  },
}
