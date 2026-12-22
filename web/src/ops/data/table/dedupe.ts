import type { NamedTable } from './header'
import { keyOf } from './key'
import { columnAt } from './view'

export interface DedupeOptions {
  /** rows are the same when these columns are; none named means all of them */
  columns: string[]
  keep: 'first' | 'last'
  /** count "ASHA " and "asha" as the same */
  loose: boolean
  /** 'unique' leaves the repeats out; 'repeats' shows only rows that have any */
  show: 'unique' | 'repeats'
}

export function dedupeTable(
  { names, rows, notes }: NamedTable,
  { columns, keep, loose, show }: DedupeOptions,
): NamedTable & { repeated: number } {
  const at = columns.length ? columns.map((name) => columnAt(names, name)) : names.map((_, i) => i)
  const keys = rows.map((row) =>
    keyOf(
      ...at.map((i) => {
        const cell = row[i] ?? ''
        return loose ? cell.trim().replace(/\s+/g, ' ').toLowerCase() : cell
      }),
    ),
  )

  const chosen = new Map<string, number>()
  const seen = new Map<string, number>()
  keys.forEach((key, i) => {
    seen.set(key, (seen.get(key) ?? 0) + 1)
    if (keep === 'last' || !chosen.has(key)) chosen.set(key, i)
  })
  const kept =
    show === 'unique'
      ? rows.filter((_, i) => chosen.get(keys[i]) === i)
      : rows.filter((_, i) => seen.get(keys[i])! > 1)
  return { names, rows: kept, notes, repeated: rows.length - chosen.size }
}
