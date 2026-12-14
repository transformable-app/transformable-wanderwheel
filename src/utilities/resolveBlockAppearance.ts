import { normalizeColorValue } from '@/Design/buildDesignCSS'

export type BlockAppearanceInput = {
  accent?: string | null
  accentForeground?: string | null
  background?: string | null
  border?: string | null
  cardBackground?: string | null
  cardForeground?: string | null
  foreground?: string | null
  heading?: string | null
  mutedForeground?: string | null
  useSiteDefaults?: boolean | null
}

export type ResolvedBlockAppearance = {
  cssVariables: Record<string, string>
  useSiteDefaults: boolean
}

const appearanceKeys = [
  ['background', '--bp-background'],
  ['foreground', '--bp-foreground'],
  ['heading', '--bp-heading'],
  ['mutedForeground', '--bp-muted-foreground'],
  ['accent', '--bp-accent'],
  ['accentForeground', '--bp-accent-foreground'],
  ['cardBackground', '--bp-card-background'],
  ['cardForeground', '--bp-card-foreground'],
  ['border', '--bp-border'],
] as const

export const resolveBlockAppearance = (
  appearance?: BlockAppearanceInput | null,
): ResolvedBlockAppearance => {
  const useSiteDefaults = appearance?.useSiteDefaults !== false

  if (useSiteDefaults || !appearance) {
    return { cssVariables: {}, useSiteDefaults: true }
  }

  const cssVariables: Record<string, string> = {}

  for (const [fieldName, cssName] of appearanceKeys) {
    const normalized = normalizeColorValue(appearance[fieldName])
    if (normalized) {
      cssVariables[cssName] = normalized
    }
  }

  return {
    cssVariables,
    useSiteDefaults: Object.keys(cssVariables).length === 0,
  }
}

/** @deprecated Use resolveBlockAppearance */
export const resolveBusinessProfileAppearance = resolveBlockAppearance

/** @deprecated Use BlockAppearanceInput */
export type BusinessProfileAppearanceInput = BlockAppearanceInput
