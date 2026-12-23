import type { Json, JsonObject } from '../json/parse'
import { printJson } from '../json/print'

export interface JsonTable {
  names: string[]
  rows: string[][]
  notes: string[]
}

/** Lists inside a record: kept in one cell as JSON, or given a column per item. */
export type ListStyle = 'cell' | 'columns'

const isObject = (value: Json): value is JsonObject =>
  value !== null && typeof value === 'object' && !Array.isArray(value) && value.kind === 'object'

function cellOf(value: Json): string {
  if (value === null) return ''
  if (typeof value === 'string') return value
  return printJson(value, { indent: 0 })
}

/**
 * The records in a JSON file. Usually that is the outermost list; services
 * often wrap it, as in {"count": 2, "items": [...]}, and then the list inside
 * is what is wanted.
 */
function findRecords(value: Json): { records: Json[]; note?: string } {
  if (Array.isArray(value)) return { records: value }
  if (isObject(value)) {
    const lists = value.entries.filter(
      ([, inner]) => Array.isArray(inner) && inner.length > 0 && inner.every(isObject),
    )
    if (lists.length === 1) {
      const [key, list] = lists[0]
      const others = value.entries.length - 1
      return {
        records: list as Json[],
        note: others
          ? `The rows are the list under "${key}"; the ${others === 1 ? 'one other value' : `${others} other values`} beside it ${others === 1 ? 'is' : 'are'} not in the table.`
          : undefined,
      }
    }
  }
  return { records: [value] }
}

/** Lays records out as rows, nested values under names such as address.city. */
export function jsonToTable(value: Json, lists: ListStyle): JsonTable {
  const { records, note } = findRecords(value)
  const notes = note ? [note] : []

  // a list of plain lists already is a table, its first row and all
  if (records.length && records.every(Array.isArray)) {
    const rows = (records as Json[][]).map((row) => row.map(cellOf))
    const width = Math.max(...rows.map((row) => row.length))
    for (const row of rows) while (row.length < width) row.push('')
    return { names: rows[0], rows: rows.slice(1), notes }
  }

  const columns = new Map<string, number>()
  let clashes = 0

  const rows = records.map((record) => {
    const row: string[] = []
    const filled = new Set<number>()

    const put = (name: string, cell: string) => {
      let own = name
      // {"a.b": 1, "a": {"b": 2}} and repeated keys both ask for a taken column
      for (let n = 2; filled.has(columns.get(own) ?? -1); n++) own = `${name}_${n}`
      if (own !== name) clashes++
      let at = columns.get(own)
      if (at === undefined) {
        at = columns.size
        columns.set(own, at)
      }
      filled.add(at)
      row[at] = cell
    }

    const spread = (inner: Json, path: string) => {
      // a record with nothing in it is a row with nothing in it
      if (!path && isObject(inner) && !inner.entries.length) return
      if (isObject(inner) && inner.entries.length) {
        for (const [key, each] of inner.entries) spread(each, path ? `${path}.${key}` : key)
      } else if (Array.isArray(inner) && inner.length && lists === 'columns') {
        inner.forEach((each, i) => spread(each, path ? `${path}.${i}` : String(i)))
      } else {
        put(path || 'value', cellOf(inner))
      }
    }
    spread(record, '')
    return row
  })

  const names = [...columns.keys()]
  if (clashes) {
    notes.push(
      `${clashes.toLocaleString('en')} ${clashes === 1 ? 'value' : 'values'} had a name already in use in the same record and went into a column ending in _2 or higher.`,
    )
  }
  return {
    names,
    rows: rows.map((row) => Array.from(names, (_, i) => row[i] ?? '')),
    notes,
  }
}
