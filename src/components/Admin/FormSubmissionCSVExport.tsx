'use client'

import { useListQuery } from '@payloadcms/ui'

const getFilteredFormID = (where: unknown): string | null => {
  if (!where || typeof where !== 'object') return null
  if (Array.isArray(where)) {
    for (const item of where) {
      const result = getFilteredFormID(item)
      if (result) return result
    }
    return null
  }

  const record = where as Record<string, unknown>
  const form = record.form
  if (form && typeof form === 'object' && 'equals' in form) {
    const value = (form as { equals?: unknown }).equals
    if (typeof value === 'string' || typeof value === 'number') return String(value)
  }

  return getFilteredFormID(record.and) || getFilteredFormID(record.or)
}

export default function FormSubmissionCSVExport() {
  const { query } = useListQuery()
  const form = getFilteredFormID(query.where)

  if (!form) {
    return (
      <button onClick={() => window.alert('Filter Form Submissions to one form before exporting CSV.')} type="button">
        Export Form CSV
      </button>
    )
  }

  return <a href={`/api/form-submissions/export-csv?form=${encodeURIComponent(form)}`}>Export Form CSV</a>
}
