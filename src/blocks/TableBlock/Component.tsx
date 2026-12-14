import React from 'react'

import type { TableBlock as TableBlockProps } from '@/payload-types'
import RichText from '@/components/RichText'
import { cn } from '@/utilities/ui'

export const TableBlock: React.FC<TableBlockProps> = ({
  caption,
  editingMethod,
  hasHeaderRow,
  richText,
  rows,
  width,
}) => {
  const wrapperClassName = width === 'full' ? 'w-full px-4 md:px-8' : 'container'

  if (editingMethod !== 'structured') {
    if (!richText) return null

    return (
      <div className={wrapperClassName}>
        <RichText data={richText} enableGutter={false} />
      </div>
    )
  }

  if (!rows?.length) return null

  const columnHeaders = hasHeaderRow
    ? rows[0]?.cells?.map((cell) => cell.value).filter(Boolean)
    : undefined

  return (
    <div className={cn(wrapperClassName)}>
      <div className="overflow-x-auto">
        <table className="table-block w-full border-collapse text-left font-[family:var(--font-barlow)]">
          {caption && (
            <caption className="mb-3 text-left font-[family:var(--font-domine)] text-xl font-bold text-[#181612]">
              {caption}
            </caption>
          )}
          <tbody>
            {rows.map((row, rowIndex) => (
              <tr className="border-b border-[#c8c2b8]" key={row.id ?? rowIndex}>
                {row.cells?.map((cell, cellIndex) => {
                  const Cell = hasHeaderRow && rowIndex === 0 ? 'th' : 'td'
                  return (
                    <Cell
                      className={cn('px-4 py-3 align-top text-[#45352a]', {
                        'font-bold text-[#181612]': Cell === 'th',
                        'table-block__cell': Cell === 'td',
                      })}
                      data-label={Cell === 'td' ? columnHeaders?.[cellIndex] : undefined}
                      key={cell.id ?? cellIndex}
                      scope={Cell === 'th' ? 'col' : undefined}
                    >
                      {cell.value}
                    </Cell>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
