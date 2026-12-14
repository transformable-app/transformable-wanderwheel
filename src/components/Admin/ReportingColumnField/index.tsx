'use client'

import { SelectField, useField, useFormFields } from '@payloadcms/ui'
import type { SelectFieldClientComponent } from 'payload'
import { useMemo } from 'react'

import { getReportingColumnOptions, isReportingSource } from '@/blocks/ReportingBlock/columns'

const getBlockPath = (path: string) => {
  const segments = path.split('.').filter(Boolean)
  const columnsIndex = segments.lastIndexOf('columns')
  return segments.slice(0, columnsIndex).join('.')
}

export const ReportingColumnField: SelectFieldClientComponent = ({ field, path }) => {
  const blockPath = useMemo(() => getBlockPath(path), [path])
  const sourcePath = `${blockPath}.source`
  const { setValue, value } = useField<string>({ path })
  const { source } = useFormFields(([fields]) => ({ source: fields[sourcePath]?.value }))
  const reportingSource = isReportingSource(source) ? source : 'seoResults'
  const options = useMemo(() => getReportingColumnOptions(reportingSource), [reportingSource])

  return <SelectField field={{ ...field, options }} path={path} value={value} onChange={(nextValue) => setValue(String(nextValue))} />
}

export default ReportingColumnField
