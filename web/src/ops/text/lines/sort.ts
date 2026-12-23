import { seeded } from '../../data/random'
import { findDates } from '../find/dates'
import { evenOut } from '../find/even'

export type SortBy = 'letters' | 'number' | 'length' | 'date' | 'shuffle' | 'flip'

export interface SortOptions {
  by: SortBy
  backwards: boolean
  /** A to Z ahead of a to z, by their codes, as many programs sort */
  codes: boolean
  /** leave the first line where it is */
  heading: boolean
  /** which shuffle; the same number gives the same order */
  seed: number
  /** 03/04 is 3 April, not March 4 */
  dayFirst: boolean
}

export interface Sorted {
  lines: string[]
  /** lines without the number or date they were to be sorted by */
  without: number
}

/** The first number in a line: 1,250.50, -3, ₹12,50,000. */
export function numberInLine(given: string): number | undefined {
  const { text: line } = evenOut(given)
  // a dash belongs to the number only when nothing stands right before it
  const found =
    /(?<![\d.])(?:(?<=^|[\s(:=$€£¥₹])-)?[$€£¥₹]?(?:\d[\d,]*(?:\.\d+)?|\.\d+)(?:e[+-]?\d+)?/iu.exec(
      line,
    )
  if (!found) return undefined
  // 3,5 is three and a half in much of the world; 3,500 stays thousands
  const plain = found[0].replace(/^([^,.]*\d),(\d{1,2})$/, '$1.$2').replace(/[,$€£¥₹]/g, '')
  const value = Number(plain)
  return Number.isFinite(value) ? value : undefined
}

const byCode = (a: string, b: string) => {
  // code points and not halves of them, or emoji would land before some letters
  const x = [...a]
  const y = [...b]
  for (let i = 0; i < x.length && i < y.length; i++) {
    if (x[i] !== y[i]) return x[i].codePointAt(0)! - y[i].codePointAt(0)!
  }
  return x.length - y.length
}

export function sortLines(given: string[], options: SortOptions): Sorted {
  const { by, backwards } = options
  const head = options.heading ? given.slice(0, 1) : []
  const lines = given.slice(head.length)
  const done = (sorted: string[], without = 0) => ({ lines: [...head, ...sorted], without })
  if (by === 'flip') return done(lines.toReversed())
  if (by === 'shuffle') {
    const next = seeded(options.seed)
    for (let i = lines.length - 1; i > 0; i--) {
      const j = Math.floor(next() * (i + 1))
      ;[lines[i], lines[j]] = [lines[j], lines[i]]
    }
    return done(lines)
  }
  const way = backwards ? -1 : 1
  if (by === 'letters') {
    // numbers inside names count as numbers, so file2 comes before file10
    const compare = options.codes
      ? byCode
      : new Intl.Collator(undefined, { numeric: true, sensitivity: 'variant' }).compare
    return done(lines.toSorted((a, b) => way * compare(a, b)))
  }
  const signs = new Intl.Segmenter(undefined, { granularity: 'grapheme' })
  const measure: (line: string) => number | undefined =
    by === 'number'
      ? numberInLine
      : by === 'length'
        ? (line) => {
            let n = 0
            for (const _ of signs.segment(line)) n++
            return n
          }
        : (line) => findDates(line, options.dayFirst)[0]?.time
  const keyed = lines.map((line) => ({ line, key: measure(line) }))
  const known = keyed.filter(({ key }) => key !== undefined)
  // what cannot be placed goes last whichever way round it is
  const unknown = keyed.filter(({ key }) => key === undefined)
  known.sort((a, b) => way * (a.key! - b.key!))
  return done(
    [...known, ...unknown].map(({ line }) => line),
    unknown.filter(({ line }) => line.trim()).length,
  )
}
