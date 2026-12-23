import type { Sheet } from '../../office/xlsx'
import type { NamedTable } from '../table/header'
import { columnTypes } from '../table/types'

const MAX_ROWS = 1_048_576
const MAX_COLUMNS = 16_384
const MAX_CHARS = 32_767

/**
 * A table as a worksheet. Columns of numbers become numbers, so they can be
 * added up; everything Excel would alter, such as 00123 or a 16-digit card
 * number, goes in as text.
 */
export function tableToSheet(
  { names, rows }: NamedTable,
  { name, hasHeader }: { name: string; hasHeader: boolean },
): { sheet: Sheet; notes: string[] } {
  if (rows.length + (hasHeader ? 1 : 0) > MAX_ROWS) {
    throw new Error(
      `An Excel sheet holds ${MAX_ROWS.toLocaleString('en')} rows and this has ${rows.length.toLocaleString('en')}. Split the file first`,
    )
  }
  if (names.length > MAX_COLUMNS) {
    throw new Error(`An Excel sheet holds ${MAX_COLUMNS.toLocaleString('en')} columns at most`)
  }

  const types = columnTypes(rows, names.length)
  const decimals = types.map((type, i) => {
    if (type !== 'number') return undefined
    let most = 0
    for (const row of rows) {
      const cell = row[i] ?? ''
      const dot = cell.indexOf('.')
      if (dot >= 0) most = Math.max(most, cell.length - dot - 1)
    }
    return most || undefined
  })

  let cut = 0
  let stripped = 0
  const text = (cell: string) => {
    // oxlint-disable-next-line no-control-regex -- a workbook cannot hold these
    if (/[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(cell)) stripped++
    if (cell.length <= MAX_CHARS) return cell
    cut++
    return cell.slice(0, MAX_CHARS)
  }
  const body = rows.map((row) =>
    row.map((cell, i) => (types[i] === 'number' && cell ? Number(cell) : text(cell))),
  )
  return {
    sheet: { name, rows: hasHeader ? [names.map(text), ...body] : body, decimals },
    notes: [
      cut &&
        `${cut.toLocaleString('en')} ${cut === 1 ? 'cell was' : 'cells were'} cut to ${MAX_CHARS.toLocaleString('en')} characters, the most Excel can hold.`,
      stripped &&
        `Invisible control characters were left out of ${stripped.toLocaleString('en')} ${stripped === 1 ? 'cell' : 'cells'}; a workbook cannot hold them.`,
    ].filter((note) => typeof note === 'string'),
  }
}
