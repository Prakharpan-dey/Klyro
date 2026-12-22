/**
 * Reads comma-separated text and its relatives without changing a thing.
 *
 * ops/office/csv.ts reads the same format for printing, and there trimming
 * cells and dropping blank rows is a kindness. Here the text is somebody's
 * data: every cell comes back exactly as written, spaces and blank rows
 * included, and what looks wrong is reported rather than repaired.
 */

export type Delimiter = ',' | ';' | '\t' | '|'

export const DELIMITERS: Delimiter[] = [',', ';', '\t', '|']

export interface TableProblem {
  /** the line of the file, counted from 1 */
  line: number
  /**
   * 'open-quote': a quote that is never closed, so the rest of the file is one cell.
   * 'after-quote': text between a closing quote and the next delimiter.
   */
  kind: 'open-quote' | 'after-quote'
}

export interface TableText {
  rows: string[][]
  /** the line each row starts on; rows and lines part ways once a cell holds a line break */
  lines: number[]
  delimiter: Delimiter
  problems: TableProblem[]
}

const QUOTE = 34
const LF = 10
const CR = 13

export function readTable(text: string, delimiter: Delimiter = sniffDelimiter(text)): TableText {
  const separator = delimiter.charCodeAt(0)
  const end = text.length
  const rows: string[][] = []
  const lines: number[] = []
  const problems: TableProblem[] = []

  let at = text.charCodeAt(0) === 0xfeff ? 1 : 0
  let line = 1
  let startedOn = 1
  let row: string[] = []

  /** Where the unquoted run starting at `from` stops. */
  const runEnd = (from: number) => {
    let i = from
    for (; i < end; i++) {
      const code = text.charCodeAt(i)
      if (code === separator || code === LF || code === CR) break
    }
    return i
  }

  const finishRow = () => {
    rows.push(row)
    lines.push(startedOn)
    row = []
  }

  while (at < end) {
    if (text.charCodeAt(at) === QUOTE) {
      const opened = line
      let value = ''
      let from = at + 1
      for (;;) {
        const quote = text.indexOf('"', from)
        if (quote < 0) {
          value += text.slice(from)
          problems.push({ line: opened, kind: 'open-quote' })
          at = end
          break
        }
        // a doubled quote is one quote, and the cell goes on
        if (text.charCodeAt(quote + 1) === QUOTE) {
          value += text.slice(from, quote + 1)
          from = quote + 2
          continue
        }
        value += text.slice(from, quote)
        at = quote + 1
        break
      }
      line += countBreaks(value)
      const stop = runEnd(at)
      if (stop > at) {
        value += text.slice(at, stop)
        problems.push({ line, kind: 'after-quote' })
        at = stop
      }
      row.push(value)
    } else {
      const stop = runEnd(at)
      row.push(text.slice(at, stop))
      at = stop
    }

    if (at >= end) break
    if (text.charCodeAt(at) === separator) {
      at++
      // the file ends on a delimiter: there is one more, empty, cell
      if (at >= end) row.push('')
      continue
    }
    // CRLF is one line break, not two
    at += text.charCodeAt(at) === CR && text.charCodeAt(at + 1) === LF ? 2 : 1
    finishRow()
    line++
    startedOn = line
  }
  if (row.length) finishRow()

  return { rows, lines, delimiter, problems }
}

function countBreaks(value: string): number {
  let count = 0
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i)
    if (code === LF || (code === CR && value.charCodeAt(i + 1) !== LF)) count++
  }
  return count
}

/** How much of a file is looked at to find its delimiter. */
const SAMPLE_CHARS = 64 * 1024
const SAMPLE_ROWS = 50

/**
 * The delimiter that cuts the first rows into the most even table. Counting
 * characters is not enough: a comma-separated file of prose is full of
 * semicolons too, but not the same number in every row.
 */
export function sniffDelimiter(text: string): Delimiter {
  const sample = text.slice(0, SAMPLE_CHARS)
  let best: Delimiter = ','
  let bestScore = 0

  for (const delimiter of DELIMITERS) {
    const { rows } = readTable(sample, delimiter)
    // the sample probably stops in the middle of a row
    if (sample.length < text.length && rows.length > 1) rows.pop()
    const widths = rows
      .filter((row) => row.length > 1 || row[0] !== '')
      .slice(0, SAMPLE_ROWS)
      .map((row) => row.length)
    const first = widths[0] ?? 1
    if (first < 2) continue
    const even = widths.filter((width) => width === first).length / widths.length
    // evenness decides; more columns only settles a tie
    const score = even * 1000 + Math.min(first, 999)
    if (score > bestScore) {
      best = delimiter
      bestScore = score
    }
  }
  return best
}
