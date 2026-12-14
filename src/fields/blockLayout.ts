import type { Field } from 'payload'

export type BlockLayoutVariantOption = {
  label: string
  value: string
}

export type BlockLayoutOptions = {
  defaultVariant: string
  extraFields?: Field[]
  variants: BlockLayoutVariantOption[]
}

export const blockLayoutFields = (options: BlockLayoutOptions): Field[] => [
  {
    name: 'layoutSettings',
    type: 'group',
    label: 'Layout',
    admin: {
      description: 'Presentation options for this block (width, spacing, and layout variant).',
    },
    fields: [
      {
        name: 'variant',
        type: 'select',
        label: 'Layout variant',
        defaultValue: options.defaultVariant,
        options: options.variants,
      },
      {
        name: 'width',
        type: 'select',
        label: 'Width',
        defaultValue: 'content',
        options: [
          { label: 'Content width', value: 'content' },
          { label: 'Full width', value: 'full' },
        ],
      },
      {
        name: 'padding',
        type: 'select',
        label: 'Section padding',
        defaultValue: 'none',
        options: [
          { label: 'None', value: 'none' },
          { label: 'Small', value: 'sm' },
          { label: 'Medium', value: 'md' },
          { label: 'Large', value: 'lg' },
        ],
      },
      {
        name: 'headingAlign',
        type: 'select',
        label: 'Heading alignment',
        defaultValue: 'left',
        options: [
          { label: 'Left', value: 'left' },
          { label: 'Center', value: 'center' },
        ],
      },
      ...(options.extraFields ?? []),
    ],
  },
]
