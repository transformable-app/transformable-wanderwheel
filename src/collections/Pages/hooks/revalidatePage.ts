import {
  revalidateCollectionItem,
  revalidateDeletedCollectionItem,
} from '../../../hooks/revalidateCollectionItem'

import type { Page } from '../../../payload-types'

export const revalidatePage = revalidateCollectionItem<Page>('pages')

export const revalidateDelete = revalidateDeletedCollectionItem<Page>('pages')
