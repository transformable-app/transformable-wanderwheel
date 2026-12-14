import type { Block } from 'payload'

export const TableBlock: Block = {
  slug: 'table',
  interfaceName: 'TableBlock',
  labels: {
    singular: 'Table',
    plural: 'Tables',
  },
  fields: [
    {
      name: 'editingMethod',
      type: 'radio',
      label: 'Editing method',
      defaultValue: 'richText',
      options: [
        { label: 'Rich text / paste HTML table', value: 'richText' },
        { label: 'CSV import / manual rows', value: 'structured' },
      ],
      admin: {
        description:
          'Rich text is the recommended option. Create a table with the editor toolbar, or copy an existing HTML table from a web page or document and paste it into the field below.',
        layout: 'vertical',
      },
      required: true,
    },
    {
      name: 'richText',
      type: 'richText',
      label: 'Table content',
      admin: {
        condition: (_, siblingData) => siblingData?.editingMethod !== 'structured',
        description:
          'Paste an existing HTML table here, or use the table control in the rich-text toolbar to create one.',
      },
    },
    {
      name: 'width',
      type: 'radio',
      defaultValue: 'content',
      options: [
        { label: 'Content width', value: 'content' },
        { label: 'Full width', value: 'full' },
      ],
      admin: { layout: 'horizontal' },
      required: true,
    },
    {
      name: 'caption',
      type: 'text',
      admin: {
        condition: (_, siblingData) => siblingData?.editingMethod === 'structured',
        description: 'Optional accessible caption displayed above the table.',
      },
    },
    {
      name: 'hasHeaderRow',
      type: 'checkbox',
      defaultValue: true,
      label: 'Use first row as column headers',
      admin: { condition: (_, siblingData) => siblingData?.editingMethod === 'structured' },
    },
    {
      name: 'rows',
      type: 'array',
      minRows: 1,
      admin: { condition: (_, siblingData) => siblingData?.editingMethod === 'structured' },
      fields: [
        {
          name: 'cells',
          type: 'array',
          minRows: 1,
          required: true,
          fields: [{ name: 'value', type: 'textarea', required: true }],
        },
      ],
    },
    {
      name: 'csvImport',
      type: 'ui',
      admin: {
        condition: (_, siblingData) => siblingData?.editingMethod === 'structured',
        components: { Field: '@/components/Admin/TableCSVImportField' },
      },
    },
  ],
}
