import type { CSSProperties } from 'react'
import React from 'react'

import { blockPresentationStyles } from '@/blocks/BlockPresentationShell'
import RichText from '@/components/RichText'
import { getBlockVariant, type BlockLayoutSettingsInput } from '@/utilities/blockPresentation'
import {
  resolveBlockAppearance,
  type BlockAppearanceInput,
} from '@/utilities/resolveBlockAppearance'
import { cn } from '@/utilities/ui'

export type BusinessProfileLayoutSettingsInput = BlockLayoutSettingsInput

export type BusinessProfileSectionShellProps = {
  appearance?: BlockAppearanceInput | null
  children?: React.ReactNode
  className?: string
  heading?: string
  id?: string
  layoutSettings?: BusinessProfileLayoutSettingsInput | null
  lede?: React.ReactNode
  summary?: unknown
}

const paddingClasses = {
  none: '',
  sm: 'py-6',
  md: 'py-8',
  lg: 'py-12',
} as const

const isLexicalRichText = (value: unknown): boolean =>
  Boolean(
    value &&
      typeof value === 'object' &&
      value !== null &&
      'root' in value &&
      typeof (value as { root: unknown }).root === 'object' &&
      (value as { root: unknown }).root !== null,
  )

const renderSummaryBody = (summary: unknown): React.ReactNode => {
  if (isLexicalRichText(summary)) {
    return (
      <div className={cn('text-base leading-7 [&_.prose]:max-w-none', blockPresentationStyles.mutedText)}>
        <RichText data={summary as never} enableGutter={false} enableProse />
      </div>
    )
  }
  if (typeof summary === 'string' && summary.trim()) {
    return <p className={cn('text-base leading-7', blockPresentationStyles.mutedText)}>{summary}</p>
  }
  return null
}

export const BusinessProfileSectionShell: React.FC<BusinessProfileSectionShellProps> = ({
  appearance,
  children,
  className,
  heading,
  id,
  layoutSettings,
  lede,
  summary,
}) => {
  const width = layoutSettings?.width ?? 'content'
  const padding = layoutSettings?.padding ?? 'none'
  const headingAlign = layoutSettings?.headingAlign ?? 'left'
  const resolvedAppearance = resolveBlockAppearance(appearance)
  const introContent = lede ?? renderSummaryBody(summary)

  if (!heading && !introContent && !children) {
    return null
  }

  const scopedStyle = Object.fromEntries(
    Object.entries(resolvedAppearance.cssVariables).map(([key, value]) => [key, value]),
  ) as CSSProperties

  return (
    <section
      className={cn(
        width === 'content' ? 'container' : 'w-full',
        paddingClasses[padding] ?? paddingClasses.none,
        !resolvedAppearance.useSiteDefaults && blockPresentationStyles.sectionBackground,
        className,
      )}
      id={id ? `block-${id}` : undefined}
      style={scopedStyle}
    >
      <div className="space-y-8">
        {(heading || introContent) && (
          <div
            className={cn(
              'max-w-3xl space-y-3',
              headingAlign === 'center' && 'mx-auto text-center',
            )}
          >
            {heading ? (
              <h2
                className={cn(
                  blockPresentationStyles.heading,
                  headingAlign === 'center' && blockPresentationStyles.headingCenter,
                )}
              >
                {heading}
              </h2>
            ) : null}
            {introContent}
          </div>
        )}
        {children}
      </div>
    </section>
  )
}

export const getBusinessProfileGridColumns = (
  columns?: string | null,
  fallback = 'grid-cols-1 md:grid-cols-2 lg:grid-cols-3',
): string => {
  switch (columns) {
    case '2':
      return 'grid-cols-1 md:grid-cols-2'
    case '3':
      return 'grid-cols-1 md:grid-cols-2 lg:grid-cols-3'
    case '4':
      return 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-4'
    default:
      return fallback
  }
}

export const getBusinessProfileVariant = (
  fallback: string,
  layoutSettings?: BusinessProfileLayoutSettingsInput | null,
): string => getBlockVariant({ layoutSettings }, fallback)

/** @deprecated Use blockPresentationStyles */
export const businessProfileStyles = blockPresentationStyles
