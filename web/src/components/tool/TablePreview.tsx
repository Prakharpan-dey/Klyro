import type { ReactNode } from 'react'
import { CaretDownIcon, CaretUpIcon } from '@phosphor-icons/react'
import { plural } from '@/lib/format'
import { cn } from '@/lib/utils'

const MAX_ROWS = 50
const MAX_COLUMNS = 40
/** A cell can hold a whole document; the start is enough to recognise it. */
const MAX_CHARS = 200

const clip = (cell: string) => (cell.length > MAX_CHARS ? `${cell.slice(0, MAX_CHARS)}…` : cell)

/** The first rows of a table, with what is not shown counted underneath. */
export function TablePreview({
  names,
  rows,
  total,
  label,
  limit = MAX_ROWS,
  columnLimit = MAX_COLUMNS,
  wrap = false,
  sort,
  onSort,
  caption,
}: {
  names: string[]
  rows: string[][]
  /** rows in the whole file; left out while only its start has been read */
  total?: number
  label: string
  limit?: number
  columnLimit?: number
  /** show long cells in full, over several lines */
  wrap?: boolean
  sort?: { column: string; descending: boolean }
  /** makes the names buttons */
  onSort?: (column: string) => void
  /** in place of the count underneath */
  caption?: ReactNode
}) {
  const columns = names.slice(0, columnLimit)
  const shown = rows.slice(0, limit)
  const more = total === undefined || total > shown.length

  return (
    <div className="mt-3.5">
      {/* reachable by keyboard, or its far columns could only be seen with a mouse */}
      <div
        role="region"
        aria-label={label}
        tabIndex={0}
        className="max-h-[420px] overflow-auto border border-line-soft outline-none focus-visible:ring-1 focus-visible:ring-ring"
      >
        <table className="w-max min-w-full border-collapse text-left font-sans text-[12px]">
          <thead className="sticky top-0 bg-panel text-foreground">
            <tr>
              {columns.map((name, i) => (
                <th
                  key={i}
                  scope="col"
                  aria-sort={
                    sort?.column === name
                      ? sort.descending
                        ? 'descending'
                        : 'ascending'
                      : undefined
                  }
                  className="max-w-72 truncate border-b border-line px-2.5 py-2 font-medium"
                >
                  {onSort ? (
                    <button
                      type="button"
                      onClick={() => onSort(name)}
                      className="inline-flex max-w-full items-center gap-1 outline-none hover:text-primary focus-visible:text-primary focus-visible:underline"
                    >
                      <span className="truncate">{clip(name)}</span>
                      {sort?.column === name &&
                        (sort.descending ? (
                          <CaretDownIcon aria-hidden />
                        ) : (
                          <CaretUpIcon aria-hidden />
                        ))}
                    </button>
                  ) : (
                    clip(name)
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="text-soft">
            {shown.map((row, r) => (
              <tr key={r} className="border-b border-line-soft last:border-0">
                {columns.map((_, i) => (
                  <td
                    key={i}
                    className={cn(
                      'px-2.5 py-1.5',
                      wrap
                        ? 'max-w-md min-w-24 align-top break-words whitespace-pre-wrap'
                        : 'max-w-72 truncate whitespace-pre',
                    )}
                  >
                    {wrap ? row[i] : clip(row[i] ?? '')}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {caption ?? (
        <p className="mt-2 font-sans text-[12.5px] leading-relaxed text-faint">
          {more
            ? `First ${shown.length}${total ? ` of ${total.toLocaleString('en')}` : ''} rows shown`
            : plural(shown.length, 'row')}
          {names.length > columns.length && ` · first ${columns.length} of ${names.length} columns`}
          {more && ' · saving covers the whole file'}
        </p>
      )}
    </div>
  )
}
