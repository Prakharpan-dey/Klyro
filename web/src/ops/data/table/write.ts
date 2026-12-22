import type { Delimiter } from './read'

export interface TableStyle {
  delimiter: Delimiter
  /** quote only the cells that need it, or every one */
  quote?: 'needed' | 'all'
  lineEnding?: '\n' | '\r\n'
  /** Excel reads a UTF-8 file as an older encoding unless it starts with this mark */
  mark?: boolean
}

/**
 * Writes rows so that reading them back gives the same rows. Every row ends
 * with a line break, the last one too, or a blank last row would be lost.
 */
export function writeTable(rows: string[][], style: TableStyle): string {
  const { delimiter, quote = 'needed', lineEnding = '\r\n', mark = false } = style
  const cell = (value: string) =>
    quote === 'all' || needsQuotes(value, delimiter) ? `"${value.replaceAll('"', '""')}"` : value

  const out = rows.map((row) => row.map(cell).join(delimiter) + lineEnding)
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
