import type { NamedTable } from '../table/header'
import { columnTypes } from '../table/types'

export type Dialect = 'postgres' | 'mysql' | 'sqlite'

export interface SqlOptions {
  dialect: Dialect
  table: string
  /** start with a CREATE TABLE */
  create: boolean
  /** empty cells in text columns as NULL; in other columns they always are */
  emptyIsNull: boolean
}

type SqlKind = 'integer' | 'bigint' | 'decimal' | 'boolean' | 'date' | 'text'

interface Column {
  name: string
  kind: SqlKind
  type: string
}

/** One INSERT carries this much at most, well under the limits databases set. */
const ROWS_PER_INSERT = 500
const CHARS_PER_INSERT = 500_000

const DATE = /^(\d{4})-(\d{2})-(\d{2})$/

function isDate(cell: string): boolean {
  const [, year, month, day] = DATE.exec(cell)?.map(Number) ?? []
  if (!year) return false
  const date = new Date(Date.UTC(year, month - 1, day))
  return date.getUTCMonth() === month - 1 && date.getUTCDate() === day
}

function quoteName(name: string, dialect: Dialect): string {
  return dialect === 'mysql'
    ? `\`${name.replaceAll('`', '``')}\``
    : `"${name.replaceAll('"', '""')}"`
}

function quoteText(text: string, dialect: Dialect): string {
  // MySQL alone reads a backslash as the start of an escape
  const safe = dialect === 'mysql' ? text.replaceAll('\\', '\\\\') : text
  return `'${safe.replaceAll("'", "''")}'`
}

/** Databases take ID and id for the same column. */
function distinctNames(names: string[]): string[] {
  const used = new Set<string>()
  return names.map((given, i) => {
    const base = given.trim() || `column_${i + 1}`
    let name = base
    for (let n = 2; used.has(name.toLowerCase()); n++) name = `${base}_${n}`
    used.add(name.toLowerCase())
    return name
  })
}

function describe(rows: string[][], i: number, type: string, dialect: Dialect): [SqlKind, string] {
  if (type === 'boolean') return ['boolean', 'BOOLEAN']
  let filled = 0
  let whole = 0
  let decimals = 0
  let longest = 0
  let dates = true
  for (const row of rows) {
    const cell = row[i]
    if (!cell) continue
    filled++
    longest = Math.max(longest, cell.length)
    if (type === 'number') {
      const [before, after = ''] = cell.replace('-', '').split('.')
      whole = Math.max(whole, before.length)
      decimals = Math.max(decimals, after.length)
    } else if (dates && !isDate(cell)) dates = false
  }
  if (type === 'number') {
    if (decimals) {
      return [
        'decimal',
        dialect === 'mysql' ? `DECIMAL(${whole + decimals}, ${decimals})` : 'NUMERIC',
      ]
    }
    // nine digits always fit in 32 bits
    return whole > 9 ? ['bigint', 'BIGINT'] : ['integer', 'INTEGER']
  }
  if (filled && dates) return ['date', 'DATE']
  // MySQL counts bytes, and a character takes up to four
  return ['text', dialect === 'mysql' && longest * 4 > 65_535 ? 'LONGTEXT' : 'TEXT']
}

export function tableToSql(
  { names, rows }: NamedTable,
  { dialect, table, create, emptyIsNull }: SqlOptions,
): { parts: string[]; notes: string[] } {
  const types = columnTypes(rows, names.length)
  const columns = distinctNames(names).map((name, i): Column => {
    const [kind, type] = describe(rows, i, types[i], dialect)
    return { name, kind, type }
  })
  const target = quoteName(table, dialect)
  const list = columns.map(({ name }) => quoteName(name, dialect)).join(', ')

  const value = (cell: string | undefined, kind: SqlKind): string => {
    if (kind === 'text') return cell || !emptyIsNull ? quoteText(cell ?? '', dialect) : 'NULL'
    if (!cell) return 'NULL'
    if (kind === 'date') return `'${cell}'`
    return kind === 'boolean' ? cell.toUpperCase() : cell
  }

  const parts: string[] = []
  const begin = rows.length ? 'BEGIN;\n' : ''
  // MySQL closes a transaction at every CREATE; the others can take it back
  const createFirst = dialect === 'mysql'
  if (!createFirst) parts.push(begin)
  if (create) {
    const lines = columns.map(({ name, type }) => `  ${quoteName(name, dialect)} ${type}`)
    // without this an older MySQL cannot store an emoji
    const set = dialect === 'mysql' ? ' CHARACTER SET utf8mb4' : ''
    parts.push(`CREATE TABLE ${target} (\n${lines.join(',\n')}\n)${set};\n\n`)
  }

  // one transaction for all the rows is far quicker than one for each
  if (createFirst) parts.push(begin)
  let batch: string[] = []
  let length = 0
  const flush = () => {
    if (batch.length) parts.push(`INSERT INTO ${target} (${list}) VALUES\n${batch.join(',\n')};\n`)
    batch = []
    length = 0
  }
  for (const row of rows) {
    const line = `  (${columns.map(({ kind }, i) => value(row[i], kind)).join(', ')})`
    if (batch.length >= ROWS_PER_INSERT || length + line.length > CHARS_PER_INSERT) flush()
    batch.push(line)
    length += line.length
  }
  flush()
  if (rows.length) parts.push('COMMIT;\n')

  const long = columns.filter(({ name }) => new TextEncoder().encode(name).length > 63).length
  const renamed = columns.filter(({ name }, i) => name !== names[i]).length
  return {
    parts,
    notes: [
      renamed &&
        `${renamed} column ${renamed === 1 ? 'name' : 'names'} changed, since databases ignore capitals and outer spaces.`,
      long &&
        `${long} column ${long === 1 ? 'name is' : 'names are'} longer than the 63 characters most databases keep.`,
    ].filter((note) => typeof note === 'string'),
  }
}
