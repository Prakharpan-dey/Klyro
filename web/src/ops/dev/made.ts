import { baseName } from '../names'
import type { OutputFile } from '../types'

/** What was found or changed, shown beside the result. */
export interface MadeTable {
  label: string
  names: string[]
  rows: string[][]
  /** rows there are, when only the first ones are here */
  total: number
}

/** What a text tool makes out of one file, before it becomes a file itself. */
export interface Made {
  text: string
  /** in place of the text, when what came out is not text */
  bytes?: Uint8Array
  /** what the saved name ends in, e.g. "-tidy.css" */
  ending: string
  type?: string
  notes?: string[]
  /** a short readout, e.g. "12 lines" */
  facts?: string
  table?: MadeTable
  /** the name to save under, in place of the source's own */
  stem?: string
}

export const count = (n: number, word: string) =>
  `${n.toLocaleString('en')} ${word}${n === 1 ? '' : 's'}`

export const lineCount = (text: string) =>
  count(text ? text.split('\n').length - Number(text.endsWith('\n')) : 0, 'line')

/** types.d.ts is "types" and ".d.ts", or its kind would be lost in the middle of the name. */
export const stem = (name: string) =>
  baseName(name).replace(/\.d$/, (d) => (/\.d\.[cm]?ts$/i.test(name) ? '' : d))

export function toOutput(source: File, made: Made): OutputFile {
  const file = new File(
    [(made.bytes as Uint8Array<ArrayBuffer>) ?? made.text],
    `${made.stem ?? stem(source.name)}${made.ending}`,
    { type: made.type ?? 'text/plain' },
  )
  return {
    file,
    sourceName: source.name,
    sourceSize: source.size,
    note: made.facts,
    warning: made.notes?.filter(Boolean).join(' ') || undefined,
  }
}

/** Half of an emoji code cannot be written in UTF-8; it becomes the mark for damage. */
export const wellFormed = (text: string) => text.replace(/\p{Cs}/gu, '\uFFFD')

/** A mistake with its place at the end, the way JsonMistake reads it back. */
export function mistake(problem: string, line: number, column: number): Error {
  return new Error(`${problem.replace(/[.:\s]+$/, '')} (line ${line}, column ${column})`)
}
