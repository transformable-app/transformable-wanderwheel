import type { Field } from 'payload'

import { blockAppearanceFields } from '@/fields/blockAppearance'
import { blockLayoutFields, type BlockLayoutOptions } from '@/fields/blockLayout'

export const blockPresentationFields = (layoutOptions: BlockLayoutOptions): Field[] => [
  ...blockLayoutFields(layoutOptions),
  ...blockAppearanceFields(),
]
