'use client'

import { CheckboxField, useDocumentInfo, useField, useForm } from '@payloadcms/ui'
import { useCallback, useEffect, useRef } from 'react'

import type { CheckboxFieldClientComponent } from 'payload'

import { parseArrayRowFieldPath, setArrayRowCollapsed } from './collapseArrayRow'

export const LinkCheckIgnoredField: CheckboxFieldClientComponent = (props) => {
  const { path: pathFromProps } = props
  const { dispatchFields } = useForm()
  const { setDocFieldPreferences } = useDocumentInfo()
  const hasAppliedInitialCollapseRef = useRef(false)

  const parsedPath = pathFromProps ? parseArrayRowFieldPath(pathFromProps) : null

  const { rows = [] } = useField<number>({
    disableFormData: !parsedPath,
    hasRows: true,
    path: parsedPath?.arrayPath ?? '',
  })

  const { value } = useField<boolean>({
    path: pathFromProps ?? '',
  })

  const collapseCurrentRow = useCallback(() => {
    if (!parsedPath) return

    const row = rows[parsedPath.rowIndex]
    if (!row?.id || row.collapsed) return

    setArrayRowCollapsed({
      arrayPath: parsedPath.arrayPath,
      collapsed: true,
      dispatchFields,
      rowID: row.id,
      rows,
      setDocFieldPreferences,
    })
  }, [dispatchFields, parsedPath, rows, setDocFieldPreferences])

  // Collapse once on load for pre-ignored rows; do not re-collapse after manual expand.
  useEffect(() => {
    if (hasAppliedInitialCollapseRef.current) return
    if (!value || !parsedPath) return

    const row = rows[parsedPath.rowIndex]
    if (!row?.id) return

    hasAppliedInitialCollapseRef.current = true

    if (!row.collapsed) {
      setArrayRowCollapsed({
        arrayPath: parsedPath.arrayPath,
        collapsed: true,
        dispatchFields,
        rowID: row.id,
        rows,
        setDocFieldPreferences,
      })
    }
  }, [dispatchFields, parsedPath, rows, setDocFieldPreferences, value])

  const onChange = useCallback(
    (checked: boolean) => {
      if (checked) {
        collapseCurrentRow()
      }
    },
    [collapseCurrentRow],
  )

  return <CheckboxField {...props} onChange={onChange} />
}
