import type { NamedTable } from './header'
import { columnAt } from './view'

export interface CleanOptions {
  /** the columns to work on; none named means all of them */
  columns: string[]
  trim: boolean
  /** several spaces in a row become one */
  squeeze: boolean
  /** N/A, NaN, null, none, unknown, - and ? count as empty */
  markers: boolean
  letters: 'keep' | 'lower' | 'upper' | 'title'
  dropRows: boolean
  dropColumns: boolean
  missing: 'keep' | 'fill' | 'above' | 'drop'
  fill: string
}

const MARKERS = /^(n\/?a|#n\/a|nan|null|none|unknown|-+|\?+)$/i
// trim() knows every kind of space, but not the marks that take up no room
const EDGES = /^[\s\u200b\u2060\ufeff]+|[\s\u200b\u2060\ufeff]+$/g

const LETTERS: Record<CleanOptions['letters'], (cell: string) => string> = {
  keep: (cell) => cell,
  lower: (cell) => cell.toLowerCase(),
  upper: (cell) => cell.toUpperCase(),
  title: (cell) =>
    cell
      .toLowerCase()
      .replace(/(^|[\s\-/("“])(\p{L})/gu, (_, before, first) => before + first.toUpperCase()),
}

const some = (count: number, one: string, many: string) =>
  `${count.toLocaleString('en')} ${count === 1 ? one : many}`

/** Cleans a table and tells, in `done`, how much of what it changed. */
export function cleanTable(
  { names, rows, notes }: NamedTable,
  options: CleanOptions,
): NamedTable & { done: string[] } {
  const { trim, squeeze, markers, letters, missing, fill } = options
  const at = options.columns.length
    ? options.columns.map((name) => columnAt(names, name))
    : names.map((_, i) => i)
  const change = LETTERS[letters]
  let changed = 0
  let blanked = 0

  let out = rows.map((row) => {
    const next = Array.from(names, (_, i) => row[i] ?? '')
    for (const i of at) {
      const before = next[i]
      let cell = before
      if (trim) cell = cell.replace(EDGES, '')
      if (squeeze) cell = cell.replace(/[^\S\r\n]{2,}/g, ' ')
      if (markers && MARKERS.test(cell.trim())) {
        cell = ''
        blanked++
      } else {
        cell = change(cell)
        if (cell !== before) changed++
      }
      next[i] = cell
    }
    return next
  })

  const done: string[] = []
  const say = (count: number, one: string, many: string) => {
    if (count) done.push(some(count, one, many))
  }
  say(changed, 'cell tidied', 'cells tidied')
  say(blanked, 'placeholder emptied', 'placeholders emptied')

  if (options.dropRows) {
    const before = out.length
    out = out.filter((row) => row.some((cell) => cell.trim()))
    say(before - out.length, 'empty row dropped', 'empty rows dropped')
  }

  let kept = names.map((name, i) => ({ name, i }))
  if (options.dropColumns && out.length) {
    kept = kept.filter(({ i }) => out.some((row) => row[i].trim()))
    say(names.length - kept.length, 'empty column dropped', 'empty columns dropped')
  }

  // filled in only now, or an empty column would no longer look empty
  const looked = at.filter((i) => kept.some((column) => column.i === i))
  if (missing === 'drop') {
    const before = out.length
    out = out.filter((row) => looked.every((i) => row[i].trim()))
    say(before - out.length, 'row with gaps dropped', 'rows with gaps dropped')
  } else if (missing !== 'keep') {
    let filled = 0
    const last: string[] = []
    for (const row of out) {
      for (const i of looked) {
        if (row[i].trim()) last[i] = row[i]
        else {
          const value = missing === 'fill' ? fill : last[i]
          if (value) {
            row[i] = value
            filled++
          }
        }
      }
    }
    say(filled, 'gap filled', 'gaps filled')
  }

  const whole = kept.length === names.length
  // names of the chosen columns are trimmed too, unless that would make two the same
  const own = kept.map(({ name }) => name)
  let renamed = 0
  if (trim) {
    kept.forEach(({ name, i }, place) => {
      const short = name.replace(EDGES, '')
      if (short === name || !short || !at.includes(i) || own.includes(short)) return
      own[place] = short
      renamed++
    })
  }
  say(renamed, 'column name tidied', 'column names tidied')

  return {
    names: own,
    rows: whole ? out : out.map((row) => kept.map(({ i }) => row[i])),
    notes,
    done,
  }
}
