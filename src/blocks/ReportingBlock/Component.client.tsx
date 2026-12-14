'use client'

import React, { useMemo, useState } from 'react'

export type ReportingColumn = { field: string; label: string }
export type ReportingRow = Record<string, unknown>

export const ReportingTable: React.FC<{ columns: ReportingColumn[]; pageSize: number; rows: ReportingRow[] }> = ({ columns, pageSize, rows }) => {
  const [page, setPage] = useState(1)
  const pageCount = Math.max(1, Math.ceil(rows.length / pageSize))
  const currentPage = Math.min(page, pageCount)
  const visibleRows = useMemo(() => rows.slice((currentPage - 1) * pageSize, currentPage * pageSize), [currentPage, pageSize, rows])
  const formatValue = (value: unknown) => {
    if (typeof value === 'boolean') return value ? 'Yes' : 'No'
    if (Array.isArray(value)) return value.join(', ')
    if (value === null || value === undefined || value === '') return '—'
    return String(value)
  }

  const renderValue = (column: ReportingColumn, value: unknown) => {
    const formattedValue = formatValue(value)
    const isURLColumn = column.field === 'url' || column.field === 'parent'
    const href = typeof value === 'string' && /^(?:https?:\/\/|\/\/|\/)/i.test(value.trim()) ? value.trim() : undefined

    if (isURLColumn && href) {
      return <a className="underline decoration-[#c8c2b8] underline-offset-2 hover:text-[#181612]" href={href} rel="noopener noreferrer" target="_blank">{formattedValue}</a>
    }

    return formattedValue
  }

  if (!rows.length) return <p className="text-[#45352a]">No report records were found for this table.</p>

  return (
    <div>
      <div className="overflow-x-auto rounded-sm border border-[#c8c2b8]">
        <table className="reporting-table w-full border-collapse text-left font-[family:var(--font-barlow)]">
          <thead className="bg-[#f0ece5]"><tr>{columns.map((column) => <th className="px-4 py-3 font-bold text-[#181612]" key={column.field} scope="col">{column.label}</th>)}</tr></thead>
          <tbody>{visibleRows.map((row, rowIndex) => <tr className="border-t border-[#c8c2b8]" key={String(row.id ?? row.url ?? rowIndex)}>{columns.map((column) => <td className="max-w-[28rem] px-4 py-3 align-top text-[#45352a]" key={column.field}>{renderValue(column, row[column.field])}</td>)}</tr>)}</tbody>
        </table>
      </div>
      {pageCount > 1 && <nav aria-label="Report table pages" className="mt-5 flex items-center justify-between gap-4">
        <p className="text-sm text-[#45352a]">Showing {(currentPage - 1) * pageSize + 1}–{Math.min(currentPage * pageSize, rows.length)} of {rows.length}</p>
        <div className="flex gap-2">
          <button className="rounded border border-[#45352a] px-3 py-2 text-sm disabled:cursor-not-allowed disabled:opacity-40" disabled={currentPage === 1} onClick={() => setPage((value) => Math.max(1, value - 1))} type="button">Previous</button>
          <button className="rounded border border-[#45352a] px-3 py-2 text-sm disabled:cursor-not-allowed disabled:opacity-40" disabled={currentPage === pageCount} onClick={() => setPage((value) => Math.min(pageCount, value + 1))} type="button">Next</button>
        </div>
      </nav>}
    </div>
  )
}
