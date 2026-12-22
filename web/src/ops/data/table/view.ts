import type { NamedTable } from './header'

export type Test =
  'contains' | 'lacks' | 'is' | 'is-not' | 'starts' | 'ends' | 'more' | 'less' | 'empty' | 'filled'

export interface Filter {
  column: string
  test: Test
  value: string
}

export interface ViewOptions {
  /** kept when any cell holds this, whatever the capitals */
  search: string
  /** a row has to pass every one */
  filters: Filter[]
  sort?: { column: string; descending: boolean }
}

/** Reads "1,250.50" and "-3" as numbers for comparing; undefined for anything else. */
export function looseNumber(cell: string): number | undefined {
  const text = cell.trim()
  if (!/^[+-]?(\d+|\d{1,3}(,\d{3})+)(\.\d+)?$/.test(text)) return undefined
  return Number(text.replaceAll(',', ''))
}

/** The place of a column that has to be there. */
export function columnAt(names: string[], name: string): number {
  const at = names.indexOf(name)
  if (at < 0) throw new Error(`There is no column called ${name}`)
  return at
}

function passes(test: Test, value: string): (cell: string) => boolean {
  const wanted = value.toLowerCase()
  const number = looseNumber(value)
  switch (test) {
    case 'contains':
      return (cell) => cell.toLowerCase().includes(wanted)
    case 'lacks':
      return (cell) => !cell.toLowerCase().includes(wanted)
    case 'is':
      return (cell) => cell.toLowerCase() === wanted
    case 'is-not':
      return (cell) => cell.toLowerCase() !== wanted
    case 'starts':
      return (cell) => cell.toLowerCase().startsWith(wanted)
    case 'ends':
      return (cell) => cell.toLowerCase().endsWith(wanted)
    case 'empty':
      return (cell) => !cell.trim()
    case 'filled':
      return (cell) => Boolean(cell.trim())
    case 'more':
    case 'less': {
      const sign = test === 'more' ? 1 : -1
      if (number !== undefined) {
        return (cell) => {
          const own = looseNumber(cell)
          return own !== undefined && (own - number) * sign > 0
        }
      }
      // dates written 2026-12-22, and anything else that sorts as text
      return (cell) => cell !== '' && (cell < value ? -1 : cell > value ? 1 : 0) * sign > 0
    }
  }
}

/** Whether a test means nothing until something is typed for it. */
export const needsValue = (test: Test) => test !== 'empty' && test !== 'filled'

export function viewTable({ names, rows, notes }: NamedTable, options: ViewOptions): NamedTable {
  const { search, filters, sort } = options
  const tests = filters
    .filter(({ test, value }) => value !== '' || !needsValue(test))
    .map(({ column, test, value }) => ({
      at: columnAt(names, column),
      ok: passes(test, value),
    }))
  const wanted = search.toLowerCase()

  let kept = rows
  if (wanted || tests.length) {
    kept = rows.filter(
      (row) =>
        tests.every(({ at, ok }) => ok(row[at] ?? '')) &&
        (!wanted || row.some((cell) => cell.toLowerCase().includes(wanted))),
    )
  }
  if (sort) kept = sortRows(kept, columnAt(names, sort.column), sort.descending)
  return { names, rows: kept, notes }
}

/** Numbers by size and text by the alphabet; empty cells last either way. */
function sortRows(rows: string[][], at: number, descending: boolean): string[][] {
  const sign = descending ? -1 : 1
  const keyed = rows.map((row) => {
    const cell = row[at] ?? ''
    return { row, cell, number: looseNumber(cell) }
  })
  const filled = keyed.filter(({ cell }) => cell.trim())
  const empty = keyed.filter(({ cell }) => !cell.trim())
  const { compare } = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' })
  const numeric = filled.every(({ number }) => number !== undefined)
  filled.sort((a, b) => sign * (numeric ? a.number! - b.number! : compare(a.cell, b.cell)))
  return [...filled, ...empty].map(({ row }) => row)
}
