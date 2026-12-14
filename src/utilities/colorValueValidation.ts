import type { Field, TextField, TextFieldValidation } from 'payload'

export const colorValueValidation: TextFieldValidation = (value) => {
  if (!value) return true

  const colorValue = String(value).trim()
  const isHex = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(colorValue)
  const isHslTriplet = /^\d{1,3}(?:\.\d+)?\s+\d{1,3}(?:\.\d+)?%\s+\d{1,3}(?:\.\d+)?%$/.test(
    colorValue,
  )

  return isHex || isHslTriplet || 'Use a hex color like #fff5d0 or an HSL triplet like 47 100% 91%.'
}

type ColorPickerFieldOptions = {
  admin?: TextField['admin']
  colors?: string[]
  defaultValue?: string
  label: string
  name: string
  validate?: TextFieldValidation
}

export const colorPickerField = ({
  colors,
  name,
  label,
  defaultValue,
  validate = colorValueValidation,
  admin,
}: ColorPickerFieldOptions): Field =>
  ({
    name,
    label,
    type: 'text',
    ...(defaultValue !== undefined ? { defaultValue } : {}),
    validate,
    admin: {
      description: 'Pick a color. Hex values are converted to the HSL triplets used by the frontend theme.',
      ...admin,
      components: {
        ...admin?.components,
        Field: {
          clientProps: colors ? { colors } : undefined,
          path: '@/components/Admin/ColorPickerField#ColorPickerFieldComponent',
        },
      },
    },
  }) satisfies TextField

export const createColorField = (name: string, label: string, defaultValue?: string): Field =>
  colorPickerField({ name, label, defaultValue })
