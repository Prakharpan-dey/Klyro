import { baseName } from '../names'
import type { OutputFile } from '../types'
import { csvToJson, type CsvToJsonOptions } from './convert/csvJson'
import { readText } from './source'
import { readTable, type Delimiter } from './table/read'

/**
 * The whole-file work of the data tools, by name. Everything here runs in
 * data.worker.ts, so a large file never holds up the page.
 */

export interface TableInput {
  file: File
  /** left out to find it from the file */
  delimiter?: Delimiter
}

async function openTable({ file, delimiter }: TableInput) {
  const { text, guessed } = await readText(file)
  const table = readTable(text, delimiter)
  if (!table.rows.length) throw new Error('There is nothing in this file')
  const notes = guessed
    ? [
        'The file does not say how its text is stored; it was read as Windows-1252, so check accents.',
      ]
    : []
  return { table, notes }
}

const count = (n: number, word: string) => `${n.toLocaleString('en')} ${word}${n === 1 ? '' : 's'}`

export const jobs = {
  async csvToJson({ options, ...input }: TableInput & { options: CsvToJsonOptions }) {
    const { table, notes } = await openTable(input)
    const made = csvToJson(table, options)
    const lines = options.shape === 'lines'
    const name = `${baseName(input.file.name)}.${lines ? 'jsonl' : 'json'}`
    return [
      {
        file: new File(made.parts, name, {
          type: lines ? 'application/x-ndjson' : 'application/json',
        }),
        sourceName: input.file.name,
        sourceSize: input.file.size,
        note: `${count(made.rows, 'row')} · ${count(made.columns, 'column')}`,
        warning: [...notes, ...made.notes].join(' ') || undefined,
      },
    ]
  },
} satisfies Record<string, (input: never) => Promise<OutputFile[]>>

export type Jobs = typeof jobs
export type JobName = keyof Jobs
