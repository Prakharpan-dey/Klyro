import type { DecodedText } from '../text'
import type { TableText } from './read'

export interface Finding {
  /** the line of the file, counted from 1 */
  line: number
  problem: string
}

export interface Report {
  /** how the file is written, as label and value */
  facts: [string, string][]
  findings: Finding[]
}

const DELIMITER_NAMES = { ',': 'comma', ';': 'semicolon', '\t': 'tab', '|': 'pipe' }
const cells = (count: number) => `${count} ${count === 1 ? 'cell' : 'cells'}`

function lineEndings(text: string): string {
  const windows = text.split('\r\n').length - 1
  const unix = text.split('\n').length - 1 - windows
  const old = text.split('\r').length - 1 - windows
  const kinds = [windows && 'Windows', unix && 'Mac and Linux', old && 'old Mac'].filter(Boolean)
  return kinds.length > 1 ? `mixed: ${kinds.join(', ')}` : kinds[0] || 'none'
}

/** Looks a table over for what trips up the programs that will read it. */
export function validateTable(
  { text, encoding, guessed, marked }: DecodedText,
  { rows, lines, delimiter, problems }: TableText,
  hasHeader: boolean,
): Report {
  const findings: Finding[] = []
  const add = (line: number, problem: string) => findings.push({ line, problem })
  const isBlank = (row: string[]) => row.length === 1 && row[0] === ''

  if (guessed) add(1, 'The text is not UTF-8. Accents may be wrong in other programs')
  if (text.includes('\uFFFD')) {
    const at = text.indexOf('\uFFFD')
    add(
      text.slice(0, at).split(/\r\n|\n|\r/).length,
      'Characters were already lost here before the file was saved (shown as \uFFFD)',
    )
  }
  for (const { line, kind } of problems) {
    add(
      line,
      kind === 'open-quote'
        ? 'A quote opens here and never closes, so the rest of the file is one cell'
        : 'There is text right after a closing quote',
    )
  }

  const first = rows.findIndex((row) => !isBlank(row))
  const header = rows[first] ?? []
  // without names the most common width is the one to hold rows to
  let width = header.length
  if (!hasHeader) {
    const seen = new Map<number, number>()
    for (const row of rows) if (!isBlank(row)) seen.set(row.length, (seen.get(row.length) ?? 0) + 1)
    width = [...seen].reduce((best, each) => (each[1] > best[1] ? each : best), [0, 0])[0]
  }

  if (hasHeader) {
    const at = lines[first] ?? 1
    const seen = new Map<string, number>()
    header.forEach((name, i) => {
      if (!name.trim()) return add(at, `Column ${i + 1} has no name`)
      if (name !== name.trim()) add(at, `The name "${name}" has spaces around it`)
      const key = name.trim().toLowerCase()
      const before = seen.get(key)
      if (before !== undefined) {
        add(at, `Columns ${before + 1} and ${i + 1} are both called "${name.trim()}"`)
      } else seen.set(key, i)
    })
  }

  let filled = 0
  // one column wide, a blank line may well be an empty value
  const last = rows.findLastIndex((row) => !isBlank(row))
  rows.forEach((row, i) => {
    if (isBlank(row)) {
      if (width > 1) add(lines[i], i > last ? 'An empty line at the end' : 'An empty line')
      return
    }
    filled++
    if (row.length !== width) {
      add(
        lines[i],
        `${cells(row.length)} here, where ${hasHeader ? 'the names have' : 'most rows have'} ${width}`,
      )
    }
  })

  findings.sort((a, b) => a.line - b.line)
  const names: Record<DecodedText['encoding'], string> = {
    'utf-8': 'UTF-8',
    'utf-16le': 'UTF-16',
    'utf-16be': 'UTF-16',
    'windows-1252': 'Windows-1252, a guess',
  }
  return {
    facts: [
      ['Rows', Math.max(0, filled - (hasHeader ? 1 : 0)).toLocaleString('en')],
      ['Columns', width.toLocaleString('en')],
      ['Separator', DELIMITER_NAMES[delimiter]],
      ['Text', names[encoding] + (marked && encoding === 'utf-8' ? ' with a mark' : '')],
      ['Line endings', lineEndings(text)],
    ],
    findings,
  }
}
