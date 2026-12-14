'use client'

import { Button, FieldLabel, fieldBaseClass, useField, useFormFields } from '@payloadcms/ui'
import { ExternalLink } from 'lucide-react'

import type { TextFieldClientComponent } from 'payload'

const getBaseUrls = (targetSnapshot: unknown): string[] => {
  if (!Array.isArray(targetSnapshot)) return []

  return targetSnapshot.filter((target): target is string => typeof target === 'string' && target.length > 0)
}

export const resolveLinkCheckUrl = (value: unknown, baseUrls: string[]): string | null => {
  if (typeof value !== 'string') return null

  const trimmed = value.trim()
  if (!trimmed) return null

  if (/^https?:\/\//i.test(trimmed)) return trimmed
  if (trimmed.startsWith('//')) return `https:${trimmed}`

  const base = baseUrls.find(Boolean)
  if (!base) {
    return trimmed.startsWith('/') ? trimmed : null
  }

  try {
    const baseUrl = new URL(/^https?:\/\//i.test(base) ? base : `http://${base}`)

    if (trimmed.startsWith('/')) {
      return `${baseUrl.origin}${trimmed}`
    }

    return new URL(trimmed, `${baseUrl.origin}/`).href
  } catch {
    return null
  }
}

export const LinkCheckUrlField: TextFieldClientComponent = (props) => {
  const { field, path } = props
  const { value } = useField<string>({ path })
  const targetSnapshot = useFormFields(([fields]) => fields.targetSnapshot?.value)
  const displayValue = typeof value === 'string' ? value : ''
  const href = resolveLinkCheckUrl(value, getBaseUrls(targetSnapshot))

  return (
    <div className={`${fieldBaseClass} text read-only`}>
      <FieldLabel label={field.label} path={path} required={field.required} />
      <div
        className={`${fieldBaseClass}__wrap`}
        style={{
          alignItems: 'flex-end',
          display: 'flex',
          gap: 'var(--base)',
          width: '100%',
        }}
      >
        <div style={{ flex: 1, minWidth: 0 }}>
          <input disabled readOnly type="text" value={displayValue} />
        </div>
        {href ? (
          <Button
            aria-label={`Open link: ${href}`}
            buttonStyle="secondary"
            icon={<ExternalLink aria-hidden size={16} strokeWidth={2} />}
            iconStyle="without-border"
            margin={false}
            onClick={(event) => {
              event.preventDefault()
              event.stopPropagation()
              window.open(href, '_blank', 'noopener,noreferrer')
            }}
            size="small"
            tooltip="Open in new tab"
            type="button"
          />
        ) : null}
      </div>
    </div>
  )
}
