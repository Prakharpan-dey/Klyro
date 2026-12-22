import type { NamedTable } from './header'
import { columnAt } from './view'

/** Where the cells of a new column come from. */
export type ColumnSource =
  | { kind: 'cell'; column: string }
  /** piece `part` of `parts`, cut at `by`; the last piece takes all that is left */
  | { kind: 'part'; column: string; by: string; part: number; parts: number }
  | { kind: 'join'; columns: string[]; by: string }

export interface NewColumn {
  name: string
  from: ColumnSource
}

function pieces(cell: string, by: string, parts: number): string[] {
  const all = by ? cell.split(by) : [cell]
  return all.length <= parts ? all : [...all.slice(0, parts - 1), all.slice(parts - 1).join(by)]
}

function reader(names: string[], from: ColumnSource): (row: string[]) => string {
  if (from.kind === 'join') {
    const at = from.columns.map((name) => columnAt(names, name))
    // an empty cell leaves no separator behind
    return (row) =>
      at
        .map((i) => row[i] ?? '')
        .filter(Boolean)
        .join(from.by)
  }
  const at = columnAt(names, from.column)
  if (from.kind === 'cell') return (row) => row[at] ?? ''
  return (row) => pieces(row[at] ?? '', from.by, from.parts)[from.part] ?? ''
}

export function arrangeColumns({ names, rows, notes }: NamedTable, plan: NewColumn[]): NamedTable {
  if (!plan.length) throw new Error('No columns are left to save')
  const read = plan.map(({ from }) => reader(names, from))
  const wanted = plan.map(({ name }) => name)
  const twice = wanted.find((name, i) => wanted.indexOf(name) !== i)
  return {
    names: wanted,
    rows: rows.map((row) => read.map((get) => get(row))),
    notes: twice === undefined ? notes : [...notes, `More than one column is called "${twice}".`],
  }
}
