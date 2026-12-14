import type { Row } from 'payload'

type CollapseArrayRowArgs = {
  arrayPath: string
  collapsed: boolean
  dispatchFields: (action: {
    path: string
    type: 'SET_ROW_COLLAPSED'
    updatedRows: Row[]
  }) => void
  rowID: string
  rows: Row[]
  setDocFieldPreferences: (path: string, preferences: { collapsed: string[] }) => void
}

const extractRowsAndCollapsedIDs = ({
  collapsed,
  rowID,
  rows,
}: {
  collapsed: boolean
  rowID: string
  rows: Row[]
}): { collapsedIDs: string[]; updatedRows: Row[] } => {
  return rows.reduce<{ collapsedIDs: string[]; updatedRows: Row[] }>(
    (acc, row) => {
      const nextRow = { ...row }

      if (rowID === row.id) {
        nextRow.collapsed = collapsed
      }

      if (nextRow.collapsed) {
        acc.collapsedIDs.push(row.id)
      }

      acc.updatedRows.push(nextRow)
      return acc
    },
    { collapsedIDs: [], updatedRows: [] },
  )
}

export const parseArrayRowFieldPath = (
  fieldPath: string,
): { arrayPath: string; rowIndex: number } | null => {
  const match = fieldPath.match(/^(.+)\.(\d+)\.[^.]+$/)

  if (!match) return null

  return {
    arrayPath: match[1],
    rowIndex: Number(match[2]),
  }
}

export const setArrayRowCollapsed = ({
  arrayPath,
  collapsed,
  dispatchFields,
  rowID,
  rows,
  setDocFieldPreferences,
}: CollapseArrayRowArgs): void => {
  const { collapsedIDs, updatedRows } = extractRowsAndCollapsedIDs({
    collapsed,
    rowID,
    rows,
  })

  dispatchFields({
    path: arrayPath,
    type: 'SET_ROW_COLLAPSED',
    updatedRows,
  })

  setDocFieldPreferences(arrayPath, { collapsed: collapsedIDs })
}
