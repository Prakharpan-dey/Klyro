import type { Delimiter, LineEnding } from './read'

export interface TableStyle {
  delimiter: Delimiter
  /** quote only the cells that need it, or every one */
  quote?: 'needed' | 'all'
  lineEnding?: LineEnding
  /** Excel reads a UTF-8 file as an older encoding unless it starts with this mark */
  mark?: boolean
  /** put a ' before cells a spreadsheet would run as a formula */
  safe?: boolean
}

const FORMULA = /^[=+\-@\t\r]/
const PLAIN_NUMBER = /^[+-]?[\d\s().,%$€£¥₹]*(e[+-]?\d+)?$/i

/**
 * Whether a spreadsheet opening this cell would run it instead of showing it.
 * Negative amounts and phone numbers start the same way and are harmless.
 */
export function isFormula(cell: string): boolean {
  return FORMULA.test(cell) && !PLAIN_NUMBER.test(cell)
}

/**
 * What to say about formulas in rows that were written without `safe`;
 * `offer` when the page has a switch for it.
 */
export function formulaNote(rows: string[][], offer = true): string | undefined {
  let count = 0
  for (const row of rows) for (const cell of row) if (isFormula(cell)) count++
  if (!count) return undefined
  const cells = count === 1 ? '1 cell starts' : `${count.toLocaleString('en')} cells start`
  const note = `${cells} like a formula, and Excel would run it.`
  return offer
    ? `${note} Turn on "Stop formulas from running" if you do not trust the source.`
    : note
}

/**
 * Writes rows so that reading them back gives the same rows. Every row ends
 * with a line break, the last one too, or a blank last row would be lost.
 */
export function writeTable(
  rows: string[][],
  style: TableStyle,
  /** rows that were blank lines and are to stay so */
  isBlankLine?: (row: number) => boolean,
): string {
  const { delimiter, quote = 'needed', lineEnding = '\r\n', mark = false, safe = false } = style
  const cell = (raw: string) => {
    const value = safe && isFormula(raw) ? `'${raw}` : raw
    return quote === 'all' || needsQuotes(value, delimiter)
      ? `"${value.replaceAll('"', '""')}"`
      : value
  }

  // bare, a row that is one empty cell would read as a mere blank line
  const line = (row: string[], i: number) =>
    row.length === 1 && !row[0] && !isBlankLine?.(i) ? '""' : row.map(cell).join(delimiter)
  const out = rows.map((row, i) => line(row, i) + lineEnding)
  return (mark ? '\uFEFF' : '') + out.join('')
}

function needsQuotes(value: string, delimiter: Delimiter): boolean {
  return (
    value.includes(delimiter) ||
    value.includes('"') ||
    value.includes('\n') ||
    value.includes('\r') ||
    // at the very start of a file this would be taken for a byte-order mark
    value.startsWith('\uFEFF')
  )
}
