import {
  revalidateCollectionItem,
  revalidateDeletedCollectionItem,
} from '../../../hooks/revalidateCollectionItem'

import type { Post } from '../../../payload-types'

export const revalidatePost = revalidateCollectionItem<Post>('posts')

export const revalidateDelete = revalidateDeletedCollectionItem<Post>('posts')
