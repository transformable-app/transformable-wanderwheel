import React from 'react'

import { BlockContentWrapper } from '@/blocks/BlockContentWrapper'
import type { BlockLayoutSettingsInput } from '@/utilities/blockPresentation'
import type { BlockAppearanceInput } from '@/utilities/resolveBlockAppearance'

import { Code } from './Component.client'

export type CodeBlockProps = {
  code: string
  language?: string
  blockType: 'code'
}

type Props = CodeBlockProps & {
  appearance?: BlockAppearanceInput | null
  className?: string
  disableInnerContainer?: boolean
  id?: string
  layoutSettings?: BlockLayoutSettingsInput | null
}

export const CodeBlock: React.FC<Props> = (props) => {
  const { className, code, disableInnerContainer, id, language, layoutSettings } = props

  return (
    <BlockContentWrapper
      disableInnerContainer={disableInnerContainer}
      id={id ?? undefined}
      layoutSettings={layoutSettings}
    >
      <div className={[className, 'not-prose'].filter(Boolean).join(' ')}>
        <Code code={code} language={language} />
      </div>
    </BlockContentWrapper>
  )
}
