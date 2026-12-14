import type { CSSProperties } from 'react'
import React from 'react'

import { cn } from '@/utilities/ui'
import {
  getBlockContainerClass,
  getBlockPaddingClass,
  type BlockLayoutSettingsInput,
} from '@/utilities/blockPresentation'
import {
  resolveBlockAppearance,
  type BlockAppearanceInput,
} from '@/utilities/resolveBlockAppearance'

export type BlockPresentationShellProps = {
  appearance?: BlockAppearanceInput | null
  children?: React.ReactNode
  className?: string
  id?: string
  layoutSettings?: BlockLayoutSettingsInput | null
  width?: 'content' | 'full' | null
}

export const blockPresentationStyles = {
  accentButton:
    'inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90 focus:outline-none focus:ring-2 focus:ring-ring [background-color:hsl(var(--bp-accent))] [color:hsl(var(--bp-accent-foreground))] hover:opacity-90',
  accentLink: 'font-medium text-primary [color:hsl(var(--bp-accent))]',
  accentText: '[color:hsl(var(--bp-accent))]',
  card:
    'rounded-lg border border-border bg-card p-5 text-card-foreground [background-color:hsl(var(--bp-card-background))] [border-color:hsl(var(--bp-border))] [color:hsl(var(--bp-card-foreground))]',
  cardBorder: 'border border-border [border-color:hsl(var(--bp-border))]',
  heading: 'text-3xl font-semibold tracking-normal [color:hsl(var(--bp-heading))]',
  headingCenter: 'text-center',
  mutedText: 'text-muted-foreground [color:hsl(var(--bp-muted-foreground))]',
  sectionBackground: '[background-color:hsl(var(--bp-background))] [color:hsl(var(--bp-foreground))]',
  surfaceMuted: 'bg-muted [background-color:hsl(var(--bp-card-background))]',
} as const

/** @deprecated Use blockPresentationStyles */
export const businessProfileStyles = blockPresentationStyles

export const BlockPresentationShell: React.FC<BlockPresentationShellProps> = ({
  appearance,
  children,
  className,
  id,
  layoutSettings,
  width,
}) => {
  const resolvedAppearance = resolveBlockAppearance(appearance)
  const scopedStyle = Object.fromEntries(
    Object.entries(resolvedAppearance.cssVariables).map(([key, value]) => [key, value]),
  ) as CSSProperties

  return (
    <div
      className={cn(
        getBlockContainerClass({ layoutSettings, width }),
        getBlockPaddingClass(layoutSettings),
        !resolvedAppearance.useSiteDefaults && blockPresentationStyles.sectionBackground,
        className,
      )}
      id={id ? `block-${id}` : undefined}
      style={scopedStyle}
    >
      {children}
    </div>
  )
}

export const getBlockPresentationGridColumns = (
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
