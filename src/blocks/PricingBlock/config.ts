import type { Block } from 'payload'

import { pricingLayoutOptions } from '@/blocks/layoutOptions'
import { blockPresentationFields } from '@/fields/blockPresentationFields'
import { link } from '@/fields/link'

export const PricingBlock: Block = {
  slug: 'pricing',
  interfaceName: 'PricingBlock',
  fields: [
    {
      name: 'plans',
      type: 'array',
      label: 'Pricing Plans',
      minRows: 1,
      fields: [
        {
          name: 'name',
          type: 'text',
          label: 'Plan Name',
          required: true,
        },
        {
          name: 'price',
          type: 'number',
          label: 'Price',
          required: true,
        },
        {
          name: 'period',
          type: 'text',
          label: 'Period',
          defaultValue: '/month',
          admin: {
            description: 'e.g., "/month", "/year", "/one-time"',
          },
        },
        {
          name: 'description',
          type: 'text',
          label: 'Description',
        },
        {
          name: 'features',
          type: 'array',
          label: 'Features',
          fields: [
            {
              name: 'feature',
              type: 'text',
              label: 'Feature',
              required: true,
            },
          ],
        },
        {
          name: 'highlighted',
          type: 'checkbox',
          label: 'Highlighted Plan',
          defaultValue: false,
        },
        {
          name: 'buttonText',
          type: 'text',
          label: 'Button Text',
          defaultValue: 'Get Started',
        },
        link({
          overrides: {
            name: 'buttonLink',
            label: 'Button Link',
          },
        }),
      ],
    },
    ...blockPresentationFields(pricingLayoutOptions),
  ],
  admin: {
    components: {
      Block: '@/components/Admin/PricingBlockPreview',
    },
  },
  labels: {
    plural: 'Pricing Tables',
    singular: 'Pricing Table',
  },
}

