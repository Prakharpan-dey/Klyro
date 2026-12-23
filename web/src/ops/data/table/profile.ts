import { amount, moment } from './amount'
import type { NamedTable } from './header'
import { cellOf, keyOf } from './key'

export type ColumnKind = 'number' | 'date' | 'true/false' | 'text' | 'empty'

export interface ColumnProfile {
  name: string
  kind: ColumnKind
  filled: number
  missing: number
  unique: number
  /** by size for numbers and dates, by the alphabet for text */
  smallest: string
  largest: string
  /** numbers only */
  average?: number
  middle?: number
  total?: number
  /** the value seen most, when any is seen twice */
  common?: { value: string; count: number }
}

const YES_NO = /^(true|false|yes|no)$/i

/** Whole numbers too long to be held exactly are codes, and nobody wants their sum. */
function isAmount(cell: string): boolean {
  const value = amount(cell)
  return value !== undefined && (Number.isSafeInteger(value) || !/^[+-]?\d+$/.test(cell.trim()))
}

/** What kind of values a column holds; every filled cell has to agree. */
export function kindOf(cells: Iterable<string>): ColumnKind {
  let kind: ColumnKind = 'empty'
  for (const cell of cells) {
    if (!cell.trim()) continue
    const own: ColumnKind = isAmount(cell)
      ? 'number'
      : moment(cell) !== undefined
        ? 'date'
        : YES_NO.test(cell.trim())
          ? 'true/false'
          : 'text'
    if (own === 'text' || (kind !== 'empty' && kind !== own)) return 'text'
    kind = own
  }
  return kind
}

function* cellsIn(counts: Map<string, number>) {
  for (const key of counts.keys()) yield cellOf(key)
}

/**
 * Sums of many decimals pick up dust in the last digits; this brushes it off.
 * Whole numbers have none, and rounding them would change real data.
 */
export const tidy = (value: number) =>
  Number.isSafeInteger(value) ? value : Number(value.toPrecision(15))

/** Adds up without letting the small errors of each step pile up (Neumaier). */
export class Sum {
  private sum = 0
  private lost = 0

  add(value: number) {
    const next = this.sum + value
    this.lost +=
      Math.abs(this.sum) >= Math.abs(value) ? this.sum - next + value : value - next + this.sum
    this.sum = next
  }

  get total() {
    return this.sum + this.lost
  }
}

export function profileTable({ names, rows }: NamedTable): ColumnProfile[] {
  return names.map((name, at) => {
    const cells: string[] = []
    const counts = new Map<string, number>()
    for (const row of rows) {
      const cell = row[at] ?? ''
      if (!cell.trim()) continue
      cells.push(cell)
      const key = keyOf(cell)
      counts.set(key, (counts.get(key) ?? 0) + 1)
    }
    const kind = kindOf(cellsIn(counts))
    const profile: ColumnProfile = {
      name,
      kind,
      filled: cells.length,
      missing: rows.length - cells.length,
      unique: counts.size,
      smallest: '',
      largest: '',
    }
    if (!cells.length) return profile

    const read = kind === 'number' ? amount : kind === 'date' ? moment : undefined
    let low = cells[0]
    let high = cells[0]
    if (read) {
      const values = Float64Array.from(cells, (cell) => read(cell)!)
      let lowest = 0
      let highest = 0
      const sum = new Sum()
      values.forEach((value, i) => {
        sum.add(value)
        if (value < values[lowest]) lowest = i
        if (value > values[highest]) highest = i
      })
      low = cells[lowest]
      high = cells[highest]
      if (kind === 'number') {
        const sorted = values.sort()
        const half = sorted.length >> 1
        profile.total = tidy(sum.total)
        profile.average = tidy(sum.total / sorted.length)
        profile.middle = tidy(
          sorted.length % 2 ? sorted[half] : (sorted[half - 1] + sorted[half]) / 2,
        )
      }
    } else {
      const { compare } = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' })
      for (const cell of cellsIn(counts)) {
        if (compare(cell, low) < 0) low = cell
        if (compare(cell, high) > 0) high = cell
      }
    }
    profile.smallest = low
    profile.largest = high

    let common: ColumnProfile['common']
    for (const [key, count] of counts) {
      if (count > 1 && count > (common?.count ?? 0)) common = { value: cellOf(key), count }
    }
    return { ...profile, common }
  })
}

export const PROFILE_NAMES = [
  'Column',
  'Kind',
  'Filled',
  'Missing',
  'Unique',
  'Smallest',
  'Largest',
  'Average',
  'Middle',
  'Total',
  'Most common',
  'Times',
]

/** One row for each column, under PROFILE_NAMES. */
export function profileRows(profiles: ColumnProfile[]): string[][] {
  const text = (value: number | undefined) => (value === undefined ? '' : String(value))
  return profiles.map((p) => [
    p.name,
    p.kind,
    text(p.filled),
    text(p.missing),
    text(p.unique),
    p.smallest,
    p.largest,
    text(p.average),
    text(p.middle),
    text(p.total),
    p.common?.value ?? '',
    text(p.common?.count),
  ])
}
