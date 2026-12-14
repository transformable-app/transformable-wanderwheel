import { cn } from '@/utilities/ui'
import React from 'react'

import { Card, CardPostData } from '@/components/Card'

export type Props = {
  posts: CardPostData[]
  relationTo?: 'posts'
}

export const CollectionArchive: React.FC<Props> = ({ posts, relationTo = 'posts' }) => {
  return (
    <div className={cn('container')}>
      <div>
        <div className="grid grid-cols-4 sm:grid-cols-8 lg:grid-cols-12 auto-rows-fr gap-y-12 gap-x-4 lg:gap-x-8">
          {posts?.map((result, index) => {
            if (typeof result === 'object' && result !== null) {
              return (
                <div className="col-span-4" key={index}>
                  <Card className="h-full" doc={result} relationTo={relationTo} />
                </div>
              )
            }

            return null
          })}
        </div>
      </div>
    </div>
  )
}
