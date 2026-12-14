import type { Widget } from 'payload'

export const defaultEmbedHeight = 400

export const embedWidget = {
  slug: 'embed',
  label: 'Embed',
  Component: '@/components/Admin/Dashboard/EmbedWidget#EmbedWidget',
  minWidth: 'medium',
  fields: [
    {
      name: 'title',
      type: 'text',
      label: 'Title',
    },
    {
      name: 'url',
      type: 'text',
      label: 'Embed URL',
      required: true,
      validate: (value: unknown) =>
        getEmbedURL(value) !== null || 'Enter a full HTTP or HTTPS URL.',
    },
    {
      name: 'height',
      type: 'number',
      label: 'Height (px)',
      defaultValue: defaultEmbedHeight,
      min: 1,
      required: true,
      validate: (value: unknown) => isEmbedHeight(value) || 'Enter a positive whole number.',
    },
  ],
} satisfies Widget

export function getEmbedURL(value: unknown): URL | null {
  if (typeof value !== 'string') return null

  const url = value.trim()
  if (!/^https?:\/\//i.test(url)) return null

  const parsed = URL.parse(url)
  return parsed && !parsed.username && !parsed.password ? parsed : null
}

export function isEmbedHeight(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value > 0
}
