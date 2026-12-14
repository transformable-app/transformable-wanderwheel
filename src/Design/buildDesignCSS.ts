import type { Design } from '@/payload-types'

type ColorToken = {
  cssName: string
  fieldName: keyof Design
}

const lightColorTokens: ColorToken[] = [
  { cssName: 'background', fieldName: 'background' },
  { cssName: 'foreground', fieldName: 'foreground' },
  { cssName: 'card', fieldName: 'card' },
  { cssName: 'card-foreground', fieldName: 'cardForeground' },
  { cssName: 'primary', fieldName: 'primary' },
  { cssName: 'primary-foreground', fieldName: 'primaryForeground' },
  { cssName: 'secondary', fieldName: 'secondary' },
  { cssName: 'secondary-foreground', fieldName: 'secondaryForeground' },
  { cssName: 'muted', fieldName: 'muted' },
  { cssName: 'muted-foreground', fieldName: 'mutedForeground' },
  { cssName: 'accent', fieldName: 'accent' },
  { cssName: 'accent-foreground', fieldName: 'accentForeground' },
  { cssName: 'border', fieldName: 'border' },
  { cssName: 'input', fieldName: 'input' },
  { cssName: 'ring', fieldName: 'ring' },
  { cssName: 'header-background', fieldName: 'headerBackground' },
  { cssName: 'header-foreground', fieldName: 'headerForeground' },
  { cssName: 'header-link', fieldName: 'headerLink' },
  { cssName: 'header-link-hover', fieldName: 'headerLinkHover' },
  { cssName: 'header-accent', fieldName: 'headerAccent' },
  { cssName: 'block-surface', fieldName: 'blockSurface' },
  { cssName: 'block-surface-foreground', fieldName: 'blockSurfaceForeground' },
  { cssName: 'block-card-background', fieldName: 'blockCardBackground' },
  { cssName: 'block-card-foreground', fieldName: 'blockCardForeground' },
  { cssName: 'block-accent', fieldName: 'blockAccent' },
  { cssName: 'block-accent-foreground', fieldName: 'blockAccentForeground' },
  { cssName: 'block-border', fieldName: 'blockBorder' },
  { cssName: 'block-tab-active', fieldName: 'blockTabActive' },
  { cssName: 'block-tab-inactive', fieldName: 'blockTabInactive' },
  { cssName: 'block-tab-foreground', fieldName: 'blockTabForeground' },
  { cssName: 'block-step-orange', fieldName: 'blockStepOrange' },
  { cssName: 'block-step-teal', fieldName: 'blockStepTeal' },
  { cssName: 'block-step-green', fieldName: 'blockStepGreen' },
]

const darkColorTokens: ColorToken[] = [
  { cssName: 'background', fieldName: 'darkBackground' },
  { cssName: 'foreground', fieldName: 'darkForeground' },
  { cssName: 'card', fieldName: 'darkCard' },
  { cssName: 'card-foreground', fieldName: 'darkCardForeground' },
  { cssName: 'primary', fieldName: 'darkPrimary' },
  { cssName: 'primary-foreground', fieldName: 'darkPrimaryForeground' },
  { cssName: 'secondary', fieldName: 'darkSecondary' },
  { cssName: 'secondary-foreground', fieldName: 'darkSecondaryForeground' },
  { cssName: 'muted', fieldName: 'darkMuted' },
  { cssName: 'muted-foreground', fieldName: 'darkMutedForeground' },
  { cssName: 'accent', fieldName: 'darkAccent' },
  { cssName: 'accent-foreground', fieldName: 'darkAccentForeground' },
  { cssName: 'border', fieldName: 'darkBorder' },
  { cssName: 'input', fieldName: 'darkInput' },
  { cssName: 'ring', fieldName: 'darkRing' },
  { cssName: 'block-surface', fieldName: 'darkBlockSurface' },
  { cssName: 'block-surface-foreground', fieldName: 'darkBlockSurfaceForeground' },
  { cssName: 'block-border', fieldName: 'darkBlockBorder' },
]

const fontStacks = {
  anton: 'var(--font-anton), sans-serif',
  geistMono:
    'var(--font-geist-mono), ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
  geistSans: 'var(--font-geist-sans), Arial, Helvetica, sans-serif',
  inter: 'var(--font-inter), Arial, Helvetica, sans-serif',
  roboto: 'var(--font-roboto), Arial, Helvetica, sans-serif',
  systemSans: 'ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
  systemSerif: 'ui-serif, Georgia, Cambria, "Times New Roman", Times, serif',
  arial: 'Arial, Helvetica, sans-serif',
  helvetica: 'Helvetica, Arial, sans-serif',
  verdana: 'Verdana, Geneva, sans-serif',
  trebuchet: '"Trebuchet MS", Arial, sans-serif',
  georgia: 'Georgia, Cambria, "Times New Roman", Times, serif',
  timesNewRoman: '"Times New Roman", Times, serif',
  courierNew: '"Courier New", Courier, monospace',
} as const

type FontKey = keyof typeof fontStacks

const isFontKey = (value: unknown): value is FontKey => {
  return typeof value === 'string' && value in fontStacks
}

const normalizeHex = (value: string): string | null => {
  const hex = value.trim()
  const match = hex.match(/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/)
  if (!match) return null

  const normalized =
    match[1].length === 3
      ? match[1]
          .split('')
          .map((character) => `${character}${character}`)
          .join('')
      : match[1]

  const red = Number.parseInt(normalized.slice(0, 2), 16) / 255
  const green = Number.parseInt(normalized.slice(2, 4), 16) / 255
  const blue = Number.parseInt(normalized.slice(4, 6), 16) / 255

  const max = Math.max(red, green, blue)
  const min = Math.min(red, green, blue)
  const lightness = (max + min) / 2
  const delta = max - min

  let hue = 0
  let saturation = 0

  if (delta !== 0) {
    saturation = delta / (1 - Math.abs(2 * lightness - 1))

    if (max === red) {
      hue = ((green - blue) / delta) % 6
    } else if (max === green) {
      hue = (blue - red) / delta + 2
    } else {
      hue = (red - green) / delta + 4
    }

    hue *= 60
    if (hue < 0) hue += 360
  }

  return `${Math.round(hue)} ${Math.round(saturation * 100)}% ${Math.round(lightness * 100)}%`
}

export const normalizeColorValue = (value: unknown): string | null => {
  if (typeof value !== 'string') return null

  const trimmed = value.trim()
  if (!trimmed) return null

  const hexValue = normalizeHex(trimmed)
  if (hexValue) return hexValue

  if (/^\d{1,3}(?:\.\d+)?\s+\d{1,3}(?:\.\d+)?%\s+\d{1,3}(?:\.\d+)?%$/.test(trimmed)) {
    return trimmed
  }

  return null
}

const buildColorDeclarations = (design: Design | null | undefined, tokens: ColorToken[]) => {
  return tokens
    .map(({ cssName, fieldName }) => {
      const value = normalizeColorValue(design?.[fieldName])

      return value ? `  --${cssName}: ${value};` : null
    })
    .filter(Boolean)
    .join('\n')
}

const getFontStack = (value: unknown, fallback: FontKey): string => {
  return fontStacks[isFontKey(value) ? value : fallback]
}

export const buildDesignCSS = (design: Design | null | undefined): string => {
  const lightColors = buildColorDeclarations(design, lightColorTokens)
  const darkColors = buildColorDeclarations(design, darkColorTokens)
  const bodyFont = getFontStack(design?.bodyFont, 'geistSans')
  const headingFont = getFontStack(design?.headingFont, 'anton')
  const accentFont = getFontStack(design?.accentFont, 'inter')

  return `
:root {
${lightColors}
  --font-body: ${bodyFont};
  --font-heading: ${headingFont};
  --font-accent: ${accentFont};
}

body {
  font-family: var(--font-body);
}

[data-theme='dark'] {
${darkColors}
}
`.trim()
}
