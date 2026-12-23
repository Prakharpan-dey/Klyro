import type { NamedTable } from './header'
import { cellOf, keyOf } from './key'
import { columnAt } from './view'

export type SplitOptions =
  /** this many rows in each file */
  | { kind: 'rows'; count: number }
  /** this many files, as even as can be */
  | { kind: 'parts'; count: number }
  /** a file for every value of a column */
  | { kind: 'value'; column: string }

export interface Part {
  /** what sets it apart: its number, or its value */
  label: string
  rows: string[][]
}

/** More than anyone wants to save, and a sign the wrong column was picked. */
const MAX_FILES = 500

function check(files: number) {
  if (files > MAX_FILES) {
    throw new Error(
      `This would make ${files.toLocaleString('en')} files, and ${MAX_FILES} is the most. Choose larger parts, or a column with fewer values`,
    )
  }
}

/** Safe in a file name on every system. */
function fileLabel(value: string): string {
  return (
    value
      .trim()
      // oxlint-disable-next-line no-control-regex -- line breaks and the like cannot be in a name
      .replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '_')
      .slice(0, 60)
      .replace(/[. ]+$/, '') || 'empty'
  )
}

export function splitTable({ names, rows }: NamedTable, options: SplitOptions): Part[] {
  if (!rows.length) throw new Error('There are no rows to split')
  if (options.kind === 'value') {
    const at = columnAt(names, options.column)
    const groups = new Map<string, string[][]>()
    for (const row of rows) {
      const value = keyOf(row[at] ?? '')
      const group = groups.get(value)
      if (group) group.push(row)
      else groups.set(value, [row])
    }
    check(groups.size)
    // Windows and macOS take Pune.csv and pune.csv for one file
    const used = new Set<string>()
    return [...groups].map(([value, own]) => {
      const wanted = fileLabel(cellOf(value))
      let label = wanted
      for (let n = 2; used.has(label.normalize().toLowerCase()); n++) label = `${wanted}_${n}`
      used.add(label.normalize().toLowerCase())
      return { label, rows: own }
    })
  }

  const { kind, count } = options
  if (!Number.isInteger(count) || count < 1) throw new Error('Enter a whole number, 1 or more')
  const files = kind === 'rows' ? Math.ceil(rows.length / count) : Math.min(count, rows.length)
  check(files)
  const digits = String(files).length
  return Array.from({ length: files }, (_, i) => {
    const [from, to] =
      kind === 'rows'
        ? [i * count, (i + 1) * count]
        : [Math.floor((i * rows.length) / files), Math.floor(((i + 1) * rows.length) / files)]
    return { label: String(i + 1).padStart(digits, '0'), rows: rows.slice(from, to) }
  })
}
