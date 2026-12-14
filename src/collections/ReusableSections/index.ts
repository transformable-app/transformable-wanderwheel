import type { CollectionConfig } from 'payload'
import { revalidatePath } from 'next/cache'

import { authenticated } from '@/access/authenticated'
import { authenticatedOrPublished } from '@/access/authenticatedOrPublished'
import { slugField } from 'payload'
import { pageLayoutBlocks } from '@/blocks/pageLayoutBlocks'

export const ReusableSections: CollectionConfig = {
  slug: 'reusable-sections',
  admin: { defaultColumns: ['title', 'slug', '_status'], useAsTitle: 'title' },
  custom: { totp: { disableAccessWrapper: { read: true } } },
  access: { admin: authenticated, create: authenticated, delete: authenticated, read: authenticatedOrPublished, update: authenticated },
  versions: { drafts: true, maxPerDoc: 50 },
  hooks: {
    afterChange: [({ doc, previousDoc }) => {
      if (doc._status === 'published' || previousDoc?._status === 'published') revalidatePath('/', 'layout')
      return doc
    }],
    afterDelete: [({ doc }) => {
      if (doc._status === 'published') revalidatePath('/', 'layout')
      return doc
    }],
  },
  fields: [
    { name: 'title', type: 'text', required: true },
    slugField({ fieldToUse: 'title' }),
    { name: 'summary', type: 'textarea' },
    {
      name: 'layout',
      type: 'blocks',
      blocks: pageLayoutBlocks.filter((block) => block.slug !== 'reusableSection'),
      admin: { description: 'Add any standard page blocks. Reusable sections cannot nest themselves.' },
    },
  ],
}
