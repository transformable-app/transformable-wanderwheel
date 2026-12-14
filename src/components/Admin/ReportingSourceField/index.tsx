'use client'

import { SelectField, useField } from '@payloadcms/ui'
import type { SelectFieldClientComponent } from 'payload'
import { useMemo } from 'react'

import { getDefaultReportingColumns, isReportingSource, type ReportingSource } from '@/blocks/ReportingBlock/columns'

const getColumnsPath = (path: string) => {
  const segments = path.split('.').filter(Boolean)
  return [...segments.slice(0, -1), 'columns'].join('.')
}

export const ReportingSourceField: SelectFieldClientComponent = ({ field, path }) => {
  const columnsPath = useMemo(() => getColumnsPath(path), [path])
  const { setValue, value } = useField<ReportingSource>({ path })
  const { setValue: setColumnsValue } = useField({ path: columnsPath })

  return (
    <SelectField
      field={field}
      path={path}
      value={value}
      onChange={(nextValue) => {
        if (typeof nextValue !== 'string' || !isReportingSource(nextValue) || nextValue === value) return

        const confirmed = window.confirm('Changing report data will reset the table columns to the recommended defaults for the new report. Continue?')
        if (!confirmed) return

        setColumnsValue(getDefaultReportingColumns(nextValue))
        setValue(nextValue)
      }}
    />
  )
}

export default ReportingSourceField
