import { nameColumns } from '../table/header'
import type { TableText } from '../table/read'

export interface CsvToJsonOptions {
  /** 'objects' is a list of records, 'arrays' a list of lists, 'lines' one record per line */
  shape: 'objects' | 'arrays' | 'lines'
  hasHeader: boolean
  /** write columns of numbers and of true/false as such rather than as text */
  typed: boolean
  /** spaces per level; 0 writes no spaces at all. Has no effect on 'lines' */
  indent: number
}

export interface JsonParts {
  /** the text in pieces, since a large file can be too long for one string */
  parts: string[]
  rows: number
  columns: number
  notes: string[]
}

type ColumnType = 'text' | 'number' | 'boolean'

const NUMBER = /^-?(0|[1-9]\d*)(\.\d+)?$/
const BOOLEAN = /^(true|false)$/i

/**
 * More digits than this and programs reading the JSON would round the number;
 * long codes and card numbers look like this too.
 */
const SAFE_DIGITS = 15

function isSafeNumber(cell: string): boolean {
  return NUMBER.test(cell) && cell.replace(/\D/g, '').length <= SAFE_DIGITS
}

/**
 * A column has a type only when every filled cell in it agrees. One 00123
 * among the postcodes keeps all of them text, so a column never mixes the two.
 */
export function columnTypes(rows: string[][], width: number): ColumnType[] {
  return Array.from({ length: width }, (_, i) => {
    let type: ColumnType | undefined
    for (const row of rows) {
      const cell = row[i]
      if (!cell) continue
      const own = isSafeNumber(cell) ? 'number' : BOOLEAN.test(cell) ? 'boolean' : 'text'
      if (own === 'text' || (type && type !== own)) return 'text'
      type = own
    }
    return type ?? 'text'
  })
}

function writeCell(cell: string | undefined, type: ColumnType): string {
  if (type === 'text') return cell === undefined ? 'null' : JSON.stringify(cell)
  if (!cell) return 'null'
  // digits go in as written, so 1.50 stays 1.50
  return type === 'boolean' ? cell.toLowerCase() : cell
}

export function csvToJson(table: TableText, options: CsvToJsonOptions): JsonParts {
  const { shape, hasHeader, typed, indent } = options
  const { names, rows, notes } = nameColumns(table, hasHeader)
  const types: ColumnType[] = typed ? columnTypes(rows, names.length) : names.map(() => 'text')
  const lines = shape === 'lines'
  const step = lines ? '' : ' '.repeat(indent)
  const space = step ? ' ' : ''
  const keys = names.map((name) => `${JSON.stringify(name)}:${space}`)

  const writeRow = (row: string[]): string => {
    if (shape === 'arrays') {
      return `[${row.map((cell, i) => writeCell(cell, types[i])).join(`,${space}`)}]`
    }
    const pairs = keys.map((key, i) => key + writeCell(row[i], types[i]))
    if (!step) return `{${pairs.join(',')}}`
    const pad = `\n${step}${step}`
    return `{${pad}${pairs.join(`,${pad}`)}\n${step}}`
  }

  const written = rows.map(writeRow)
  if (shape === 'arrays' && hasHeader) {
    written.unshift(`[${names.map((name) => JSON.stringify(name)).join(`,${space}`)}]`)
  }

  const between = lines ? '\n' : step ? `,\n${step}` : ','
  const parts: string[] = []
  // joined a few thousand at a time: quicker than one by one, and no string gets huge
  for (let i = 0; i < written.length; i += 5000) {
    parts.push((i ? between : '') + written.slice(i, i + 5000).join(between))
  }
  if (lines) {
    if (parts.length) parts.push('\n')
  } else if (!written.length) parts.push('[]\n')
  else {
    parts.unshift(step ? `[\n${step}` : '[')
    parts.push(step ? '\n]\n' : ']\n')
  }
  return { parts, rows: rows.length, columns: names.length, notes }
}
