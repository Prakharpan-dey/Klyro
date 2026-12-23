import { baseName } from '../names'

/** Text as lines, with what is needed to put it back the way it was. */
export interface LineText {
  lines: string[]
  /** how its lines end; the most common one, when they differ */
  ending: string
  /** the last line had an end too */
  closed: boolean
  /** lines ended in more than one way */
  mixed: boolean
}

export function readLines(text: string): LineText {
  const windows = text.match(/\r\n/g)?.length ?? 0
  const plain = (text.match(/\n/g)?.length ?? 0) - windows
  const old = (text.match(/\r/g)?.length ?? 0) - windows
  const most = Math.max(windows, plain, old)
  const ending = !most || most === plain ? '\n' : most === windows ? '\r\n' : '\r'
  const lines = text.split(/\r\n|\n|\r/)
  const closed = lines.length > 1 && lines.at(-1) === ''
  if (closed) lines.pop()
  return {
    lines: text ? lines : [],
    ending,
    closed,
    mixed: [windows, plain, old].filter(Boolean).length > 1,
  }
}

export const writeLines = (lines: string[], { ending, closed }: LineText) =>
  lines.join(ending) + (closed && lines.length ? ending : '')

export const mixedNote = ({ mixed }: LineText) =>
  mixed ? 'Its lines ended in more than one way; now they all end alike.' : ''

/**
 * Runs something that thinks in \n on text from Windows, and puts its line ends
 * back. Text that mixes them is left as it is, or untouched lines would change.
 */
export function inPlainLines(text: string, work: (text: string) => string): string {
  const windows = text.includes('\r\n') && !/(?:^|[^\r])\n|\r(?!\n)/.test(text)
  return windows ? work(text.replaceAll('\r\n', '\n')).replaceAll('\n', '\r\n') : work(text)
}

/** "-sorted.csv" for a CSV file: text of any kind stays that kind. */
export function sameEnding(file: { name: string }, added: string): string {
  const kind = file.name.slice(baseName(file.name).length)
  return `${added}${/^\.\w{1,8}$/.test(kind) ? kind : '.txt'}`
}
