'use client'

import type { UIFieldClientComponent } from 'payload'

import { Button, useField } from '@payloadcms/ui'
import React from 'react'
import { toast } from 'sonner'

type TableRow = { cells: { value: string }[] }

const getSiblingRowsPath = (fieldPath?: string) => {
  const segments = fieldPath?.split('.').filter(Boolean) ?? []
  return [...segments.slice(0, -1), 'rows'].join('.') || 'rows'
}

const parseCSV = (input: string): string[][] => {
  const rows: string[][] = []
  let row: string[] = []
  let value = ''
  let quoted = false

  for (let index = 0; index < input.length; index += 1) {
    const character = input[index]
    const nextCharacter = input[index + 1]

    if (character === '"') {
      if (quoted && nextCharacter === '"') {
        value += '"'
        index += 1
      } else {
        quoted = !quoted
      }
    } else if (character === ',' && !quoted) {
      row.push(value)
      value = ''
    } else if ((character === '\n' || character === '\r') && !quoted) {
      if (character === '\r' && nextCharacter === '\n') index += 1
      row.push(value)
      rows.push(row)
      row = []
      value = ''
    } else {
      value += character
    }
  }

  row.push(value)
  if (row.some((cell) => cell.length > 0) || rows.length === 0) rows.push(row)

  return rows.filter((cells) => cells.some((cell) => cell.trim().length > 0))
}

export const TableCSVImportField: UIFieldClientComponent = ({ path }) => {
  const inputRef = React.useRef<HTMLInputElement>(null)
  const rowsPath = React.useMemo(() => getSiblingRowsPath(path), [path])
  const { setValue } = useField<TableRow[]>({ path: rowsPath })

  const importFile = React.useCallback(
    async (event: React.ChangeEvent<HTMLInputElement>) => {
      const file = event.target.files?.[0]
      event.target.value = ''
      if (!file) return

      try {
        const parsedRows = parseCSV(await file.text())
        if (!parsedRows.length) {
          toast.error('The CSV file does not contain any rows.')
          return
        }

        setValue(parsedRows.map((cells) => ({ cells: cells.map((value) => ({ value })) })))
        toast.success(`Imported ${parsedRows.length} table rows.`)
      } catch {
        toast.error('The CSV file could not be read.')
      }
    },
    [setValue],
  )

  return (
    <div style={{ marginBottom: 'var(--base)' }}>
      <input accept=".csv,text/csv" hidden onChange={importFile} ref={inputRef} type="file" />
      <Button
        buttonStyle="secondary"
        onClick={() => inputRef.current?.click()}
        size="small"
        type="button"
      >
        Import CSV
      </Button>
      <p className="field-description" style={{ marginTop: 'calc(var(--base) / 2)' }}>
        Replaces the current rows. Quoted values, commas, and line breaks are supported.
      </p>
    </div>
  )
}

export default TableCSVImportField
