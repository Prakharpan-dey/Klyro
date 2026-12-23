import type { TableProblem, TableText } from './read'

export interface NamedTable {
  /** one name per column, none empty and none twice */
  names: string[]
  rows: string[][]
  /** what had to be decided to get there, in words */
  notes: string[]
}

const isBlank = (row: string[]) => row.length === 1 && row[0] === ''

/** Names for `width` columns: the given ones where they are usable. */
export function uniqueNames(given: string[], width: number): string[] {
  const taken = new Set(given)
  const used = new Set<string>()
  return Array.from({ length: width }, (_, i) => {
    let name = given[i] || `column_${i + 1}`
    if (used.has(name)) {
      let n = 2
      while (used.has(`${name}_${n}`) || taken.has(`${name}_${n}`)) n++
      name = `${name}_${n}`
    }
    used.add(name)
    return name
  })
}

const some = (count: number, one: string, many: string) =>
  `${count.toLocaleString('en')} ${count === 1 ? one : many}`

/** What the quotes in a file did to its cells. `partial`: only its start was read. */
export function quoteNotes(problems: TableProblem[], partial = false): string[] {
  const notes: string[] = []
  const open = problems.find((p) => p.kind === 'open-quote')
  // the quote may well close further on
  if (open && !partial) {
    notes.push(`A quote opened on line ${open.line} is never closed; all after it is one cell.`)
  }
  const after = problems.filter((p) => p.kind === 'after-quote')
  if (after.length) {
    notes.push(
      `${some(after.length, 'cell has', 'cells have')} text right after a closing quote and lost the quotes, the first on line ${after[0].line}.`,
    )
  }
  return notes
}

/**
 * Splits off the header and makes the columns addressable by name. Nothing is
 * thrown away quietly: cells past the last header get a column of their own,
 * and every such decision is noted.
 */
export function nameColumns(
  { rows, problems, quotedBlanks }: TableText,
  hasHeader: boolean,
): NamedTable {
  const notes: string[] = []
  const body = rows.filter((row, i) => !isBlank(row) || quotedBlanks?.has(i))
  const blank = rows.length - body.length
  const given = hasHeader ? (body.shift() ?? []) : []
  const width = body.reduce((most, row) => Math.max(most, row.length), given.length)
  const names = uniqueNames(given, width)

  if (hasHeader) {
    const changed = names.filter((name, i) => name !== given[i])
    if (changed.length) {
      const shown = changed.slice(0, 3).join(', ') + (changed.length > 3 ? ', …' : '')
      notes.push(
        `${some(changed.length, 'column', 'columns')} got a new name, since the old one was missing or repeated: ${shown}.`,
      )
    }
  }
  const uneven = body.filter((row) => row.length !== (hasHeader ? given.length : width)).length
  if (uneven) {
    notes.push(`${some(uneven, 'row has', 'rows have')} more or fewer cells than the rest.`)
  }
  // in a table one column wide a blank line may well be an empty value
  if (blank) notes.push(`${some(blank, 'blank line was', 'blank lines were')} left out.`)

  notes.push(...quoteNotes(problems))
  return { names, rows: body, notes }
}
