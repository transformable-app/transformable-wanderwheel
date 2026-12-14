import type { BlockAppearanceInput } from '@/utilities/resolveBlockAppearance'

export type BlockLayoutSettingsInput = {
  aspectRatio?: string | null
  columns?: string | null
  gap?: 'lg' | 'md' | 'sm' | null
  headingAlign?: 'center' | 'left' | null
  padding?: 'lg' | 'md' | 'none' | 'sm' | null
  variant?: string | null
  width?: 'content' | 'full' | null
}

export type BlockPresentationProps = {
  appearance?: BlockAppearanceInput | null
  aspectRatio?: string | null
  columns?: string | null
  displayMode?: string | null
  gap?: 'lg' | 'md' | 'sm' | null
  layout?: string | null
  layoutSettings?: BlockLayoutSettingsInput | null
  style?: string | null
  width?: 'content' | 'full' | null
}

export const getBlockWidth = (
  props: BlockPresentationProps,
  fallback: 'content' | 'full' = 'content',
): 'content' | 'full' => props.layoutSettings?.width ?? props.width ?? fallback

export const getBlockVariant = (props: BlockPresentationProps, fallback: string): string =>
  props.layoutSettings?.variant ??
  props.layout ??
  props.style ??
  props.displayMode ??
  fallback

export const getBlockColumns = (
  props: BlockPresentationProps,
  fallback = '3',
): string => props.layoutSettings?.columns ?? props.columns ?? fallback

export const getBlockGap = (
  props: BlockPresentationProps,
  fallback: 'lg' | 'md' | 'sm' = 'md',
): 'lg' | 'md' | 'sm' => props.layoutSettings?.gap ?? props.gap ?? fallback

export const getBlockAspectRatio = (
  props: BlockPresentationProps,
  fallback = 'auto',
): string => props.layoutSettings?.aspectRatio ?? props.aspectRatio ?? fallback

export const getBlockHeadingAlign = (
  layoutSettings?: BlockLayoutSettingsInput | null,
): 'center' | 'left' => layoutSettings?.headingAlign ?? 'left'

export const getBlockPaddingClass = (
  layoutSettings?: BlockLayoutSettingsInput | null,
): string => {
  switch (layoutSettings?.padding) {
    case 'sm':
      return 'py-6'
    case 'md':
      return 'py-8'
    case 'lg':
      return 'py-12'
    default:
      return ''
  }
}

export const getBlockContainerClass = (
  props: BlockPresentationProps,
  fallback: 'content' | 'full' = 'content',
): string => (getBlockWidth(props, fallback) === 'content' ? 'container' : 'w-full')
