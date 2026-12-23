import { toOutput, type Made, type MadeTable } from './dev/made'
import type { OutputFile } from './types'

export type { MadeTable } from './dev/made'

/** Text in, text out, by name: each such job can be previewed and then saved. */
export type TextJobTable = Record<string, (input: never) => Promise<Made>>

export interface FileJobInput {
  job: string
  file: File
  options: unknown
}

const PREVIEW_CHARS = 20_000

export interface MadeStart {
  text: string
  /** there is more of it than this */
  partial: boolean
  notes: string[]
  facts?: string
  table?: MadeTable
  /** set when what came out is a file and not text */
  file?: { name: string; size: number; type: string }
}

/** The two things a page asks of its text jobs. */
export function fileJobs<T extends TextJobTable>(table: T) {
  type Asked = Omit<FileJobInput, 'job'> & { job: keyof T }
  const run = ({ job, file, options }: Asked): Promise<Made> =>
    table[job]({ file, options } as never)

  return {
    async save(input: Asked): Promise<OutputFile[]> {
      return [toOutput(input.file, await run(input))]
    },

    async start(input: Asked): Promise<MadeStart> {
      const made = await run(input)
      const { file } = toOutput(input.file, made)
      return {
        text: made.text.slice(0, PREVIEW_CHARS),
        partial: made.text.length > PREVIEW_CHARS,
        notes: (made.notes ?? []).filter(Boolean),
        facts: made.facts,
        table: made.table,
        file: made.bytes && { name: file.name, size: file.size, type: file.type },
      }
    },
  }
}
