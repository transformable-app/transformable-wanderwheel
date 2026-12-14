import type { Field } from 'payload'

import { colorPickerField } from '@/utilities/colorValueValidation'

const conditionalColorField = (name: string, label: string): Field =>
  colorPickerField({
    name,
    label,
    admin: {
      condition: (_, siblingData) => siblingData?.useSiteDefaults === false,
    },
  })

export const blockAppearanceFields = (): Field[] => [
  {
    name: 'appearance',
    type: 'group',
    label: 'Appearance',
    admin: {
      description: 'Optional color overrides for this block. Uses global Design settings when enabled.',
    },
    fields: [
      {
        name: 'useSiteDefaults',
        type: 'checkbox',
        label: 'Use site default colors',
        defaultValue: true,
        admin: {
          description: 'When enabled, this block uses the global Design settings.',
        },
      },
      conditionalColorField('background', 'Background'),
      conditionalColorField('foreground', 'Foreground'),
      conditionalColorField('heading', 'Heading'),
      conditionalColorField('mutedForeground', 'Muted text'),
      conditionalColorField('accent', 'Accent'),
      conditionalColorField('accentForeground', 'Accent foreground'),
      conditionalColorField('cardBackground', 'Card background'),
      conditionalColorField('cardForeground', 'Card foreground'),
      conditionalColorField('border', 'Border'),
    ],
  },
]
