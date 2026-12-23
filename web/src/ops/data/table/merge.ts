import type { NamedTable } from './header'
import { keyOf } from './key'
import { columnAt } from './view'

export type MergeOptions =
  /** one file's rows under another's, columns lined up by name or by place */
  | { kind: 'stack'; by: 'names' | 'place'; addSource: boolean }
  /** two files side by side, where a column of each holds the same value */
  | {
      kind: 'join'
      left: string
      right: string
      /** rows of the first file only, rows found in both, or every row of either */
      keep: 'left' | 'both' | 'all'
      /** count "A7 " and "a7" as the same */
      loose: boolean
    }

export interface Source {
  file: string
  table: NamedTable
}

/** Past this a join is a mistake: a column that is not a key after all. */
const MAX_ROWS = 5_000_000

const n = (count: number) => count.toLocaleString('en')
const rowsOf = (count: number) => `${n(count)} ${count === 1 ? 'row' : 'rows'}`

/** A name that is not taken yet, and is from now on. */
function claim(name: string, taken: Set<string>): string {
  let own = name
  for (let i = 2; taken.has(own); i++) own = `${name}_${i}`
  taken.add(own)
  return own
}

export function mergeTables(sources: Source[], options: MergeOptions): NamedTable {
  if (options.kind === 'join') {
    if (sources.length !== 2) throw new Error('Joining needs exactly two files')
    return join(sources[0].table, sources[1].table, options)
  }
  return stack(sources, options)
}

function stack(
  sources: Source[],
  { by, addSource }: Extract<MergeOptions, { kind: 'stack' }>,
): NamedTable {
  const names: string[] = []
  const at = new Map<string, number>()
  const places = sources.map(({ table }) =>
    table.names.map((name, i) => {
      if (by === 'place') {
        names[i] ??= name
        return i
      }
      let place = at.get(name)
      if (place === undefined) {
        place = names.length
        at.set(name, place)
        names.push(name)
      }
      return place
    }),
  )

  const rows: string[][] = []
  sources.forEach(({ file, table }, s) => {
    for (const row of table.rows) {
      const next = new Array<string>(names.length).fill('')
      row.forEach((cell, i) => (next[places[s][i]] = cell))
      if (addSource) next.push(file)
      rows.push(next)
    }
  })

  const notes: string[] = []
  const partly = names.filter((_, i) => places.some((own) => !own.includes(i)))
  if (partly.length) {
    const shown = partly.slice(0, 5).join(', ') + (partly.length > 5 ? ', …' : '')
    notes.push(
      by === 'names'
        ? `Not every file has these columns, so they have gaps: ${shown}.`
        : 'The files do not all have the same number of columns.',
    )
  }
  const [first] = sources
  if (
    by === 'place' &&
    sources.some(({ table }) =>
      table.names.some((name, i) => name !== first.table.names[i] && i < first.table.names.length),
    )
  ) {
    notes.push('The files name their columns differently; the names of the first file are used.')
  }
  if (addSource) names.push(claim('file', new Set(names)))
  return { names, rows, notes }
}

function join(
  left: NamedTable,
  right: NamedTable,
  options: Extract<MergeOptions, { kind: 'join' }>,
): NamedTable {
  const { keep, loose } = options
  const l = columnAt(left.names, options.left)
  const r = columnAt(right.names, options.right)
  // an empty cell is a missing key, not one that matches every other gap
  const matchOn = (cell = '') => {
    const plain = loose ? cell.trim().toLowerCase() : cell
    return plain && keyOf(plain)
  }

  const found = new Map<string, number[]>()
  right.rows.forEach((row, i) => {
    const key = matchOn(row[r])
    if (!key) return
    const same = found.get(key)
    if (same) same.push(i)
    else found.set(key, [i])
  })

  const taken = new Set(left.names)
  const others = right.names.map((_, i) => i).filter((i) => i !== r)
  const names = [...left.names, ...others.map((i) => claim(right.names[i], taken))]
  const wide = left.names.length
  const put = (own: string[] | undefined, other: string[] | undefined) => [
    ...Array.from({ length: wide }, (_, i) => own?.[i] ?? (i === l ? (other?.[r] ?? '') : '')),
    ...others.map((i) => other?.[i] ?? ''),
  ]

  const rows: string[][] = []
  const used = new Set<number>()
  let matched = 0
  let several = 0
  for (const row of left.rows) {
    const same = found.get(matchOn(row[l]))
    if (same) {
      matched++
      if (same.length > 1) several++
      if (rows.length + same.length > MAX_ROWS) {
        throw new Error('These columns match far too often to join on. Pick one with unique values')
      }
      for (const i of same) {
        used.add(i)
        rows.push(put(row, right.rows[i]))
      }
    } else if (keep !== 'both') rows.push(put(row, undefined))
  }
  const alone = right.rows.length - used.size
  if (keep === 'all') {
    right.rows.forEach((row, i) => {
      if (!used.has(i)) rows.push(put(undefined, row))
    })
  }

  const notes = [
    `${n(matched)} of ${rowsOf(left.rows.length)} in the first file ${matched === 1 ? 'has' : 'have'} a match; ${rowsOf(alone)} of the second ${alone === 1 ? 'has' : 'have'} none.`,
  ]
  if (several) {
    notes.push(
      `${rowsOf(several)} matched more than once and ${several === 1 ? 'is' : 'are'} repeated.`,
    )
  }
  return { names, rows, notes }
}
