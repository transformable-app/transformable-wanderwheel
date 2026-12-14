import type { Block } from 'payload'

export const ReusableSectionBlock: Block = {
  slug: 'reusableSection',
  labels: { singular: 'Reusable section', plural: 'Reusable sections' },
  fields: [{ name: 'section', type: 'relationship', relationTo: 'reusable-sections', required: true, admin: { description: 'Choose a published section maintained in the Reusable Sections collection.' } }],
}
