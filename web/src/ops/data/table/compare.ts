import type { NamedTable } from './header'
import { keyOf } from './key'
import { columnAt } from './view'

export interface CompareOptions {
  /** the columns that say which row is which; none means whole rows are compared */
  keys: string[]
  /** count "Asha " and "asha" as the same */
  loose: boolean
  /** list the rows that did not change as well */
  showSame: boolean
}

export interface Comparison extends NamedTable {
  added: number
  removed: number
  changed: number
  same: number
}

/** The first shared column whose values are all there and all different, in both files. */
export function guessKey(before: NamedTable, after: NamedTable): string[] {
  const distinct = ({ names, rows }: NamedTable, name: string) => {
    const at = names.indexOf(name)
    const seen = new Set(rows.map((row) => keyOf(row[at] ?? '')))
    return rows.length > 0 && seen.size === rows.length && !seen.has(keyOf(''))
  }
  const key = before.names.find(
    (name) => after.names.includes(name) && distinct(before, name) && distinct(after, name),
  )
  return key === undefined ? [] : [key]
}

const list = (names: string[]) => names.slice(0, 5).join(', ') + (names.length > 5 ? ', …' : '')

/**
 * What has to happen to `before` to make `after`. Rows are matched by key
 * wherever they stand, so a file that was only sorted shows no difference.
 */
export function compareTables(
  before: NamedTable,
  after: NamedTable,
  { keys, loose, showSame }: CompareOptions,
): Comparison {
  const names = before.names.filter((name) => after.names.includes(name))
  if (!names.length) throw new Error('The two files have no column names in common')
  const a = names.map((name) => columnAt(before.names, name))
  const b = names.map((name) => columnAt(after.names, name))
  const keyAt = (keys.length ? keys : names).map((name) => columnAt(names, name))

  const plain = (cell: string) => (loose ? cell.trim().replace(/\s+/g, ' ').toLowerCase() : cell)
  const pick = (row: string[], at: number[]) => at.map((i) => row[i] ?? '')
  const rowKey = (cells: string[]) => keyOf(...keyAt.map((i) => plain(cells[i])))

  // equal keys wait in line, so repeated rows pair off one by one
  const waiting = new Map<string, number[]>()
  let repeated = false
  const old = before.rows.map((row) => pick(row, a))
  old.forEach((cells, i) => {
    const key = rowKey(cells)
    const line = waiting.get(key)
    if (line) {
      line.push(i)
      repeated = true
    } else waiting.set(key, [i])
  })

  const counts = { added: 0, removed: 0, changed: 0, same: 0 }
  const matched = new Set<number>()
  const found = after.rows.map((row) => {
    const cells = pick(row, b)
    const at = waiting.get(rowKey(cells))?.shift()
    if (at === undefined) {
      counts.added++
      return ['added', ...cells]
    }
    matched.add(at)
    let differs = false
    const shown = cells.map((cell, i) => {
      if (plain(cell) === plain(old[at][i])) return cell
      differs = true
      return `${old[at][i] || '(empty)'} → ${cell || '(empty)'}`
    })
    counts[differs ? 'changed' : 'same']++
    return [differs ? 'changed' : 'same', ...shown]
  })
  const rows = showSame ? found : found.filter(([what]) => what !== 'same')
  old.forEach((cells, i) => {
    if (matched.has(i)) return
    counts.removed++
    rows.push(['removed', ...cells])
  })

  const notes: string[] = []
  const gone = before.names.filter((name) => !after.names.includes(name))
  const fresh = after.names.filter((name) => !before.names.includes(name))
  if (gone.length) notes.push(`Only the first file has: ${list(gone)}.`)
  if (fresh.length) notes.push(`Only the second file has: ${list(fresh)}.`)
  if (keys.length && repeated) {
    notes.push(`${list(keys)} is not different in every row, so equal ones were paired in order.`)
  }
  const label = names.includes('change') ? 'what changed' : 'change'
  return { names: [label, ...names], rows, notes, ...counts }
}
