import React from 'react'

import { cn } from '@/utilities/ui'
import {
  getBlockContainerClass,
  type BlockPresentationProps,
} from '@/utilities/blockPresentation'

type BlockContentWrapperProps = BlockPresentationProps & {
  children: React.ReactNode
  className?: string
  disableInnerContainer?: boolean
  id?: string
}

export const BlockContentWrapper: React.FC<BlockContentWrapperProps> = ({
  children,
  className,
  disableInnerContainer,
  id,
  ...presentationProps
}) => {
  if (disableInnerContainer) {
    return <>{children}</>
  }

  return (
    <div
      className={cn('my-16', getBlockContainerClass(presentationProps), className)}
      id={id ? `block-${id}` : undefined}
    >
      {children}
    </div>
  )
}
