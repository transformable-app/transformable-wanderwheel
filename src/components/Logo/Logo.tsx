import clsx from 'clsx'
import React from 'react'

import { WanderwheelMark } from '@/components/WanderwheelMark'

interface Props {
  className?: string
}

export const Logo = (props: Props) => {
  const { className } = props

  return (
    <span className={clsx('inline-flex items-center gap-2.5', className)}>
      <WanderwheelMark badge="#f5efe2" route="#a83f21" className="h-[34px] w-auto shrink-0" />
      <span className="text-[26px] font-bold leading-none tracking-tight">Wanderwheel</span>
    </span>
  )
}