import { baseName } from '../names'
import { writeWorkbook } from '../office/xlsx'
import type { OutputFile } from '../types'
import { csvToJson, type CsvToJsonOptions } from './convert/csvJson'
import { jsonToTable, type ListStyle } from './convert/jsonTable'
import { openWorkbook, sheetToRows } from './convert/sheetTable'
import { tableToSql, type SqlOptions } from './convert/sql'
import { tableToSheet } from './convert/tableSheet'
import { jsonToTypes, type TypeOptions } from './convert/typescript'
import { parseJsonOrLines } from './json/lines'
import { printJson } from './json/print'
import { readText } from './source'
import { changeTable, type Change } from './table/change'
import { nameColumns } from './table/header'
import { readTable, type Delimiter } from './table/read'
import { formulaNote, writeTable, type TableStyle } from './table/write'

/**
 * The whole-file work of the data tools, by name. Everything here runs in
 * data.worker.ts, so a large file never holds up the page.
 */

export interface TableInput {
  file: File
  /** left out to find it from the file */
  delimiter?: Delimiter
}

export interface ChangeInput extends TableInput {
  hasHeader: boolean
  change: Change
}

/** Rows handed back for a preview; the page shows no more than this. */
const PREVIEW_ROWS = 50
const PREVIEW_CHARS = 20_000

/** What the saved file's name ends in. */
function suffix(change: Change): string {
  if (change.kind === 'dedupe') return change.options.show
  return { view: 'rows', clean: 'clean', columns: 'columns' }[change.kind]
}

const GUESSED =
  'The file does not say how its text is stored; it was read as Windows-1252, so check accents.'

const count = (n: number, word: string) => `${n.toLocaleString('en')} ${word}${n === 1 ? '' : 's'}`
const size = (rows: number, columns: number) =>
  `${count(rows, 'row')} · ${count(columns, 'column')}`

async function openTable({ file, delimiter }: TableInput) {
  const { text, marked, guessed } = await readText(file)
  const table = readTable(text, delimiter)
  if (!table.rows.length) throw new Error('There is nothing in this file')
  // how it was written, for tools that hand the same kind of file back
  const style: TableStyle = {
    delimiter: table.delimiter,
    lineEnding: text.includes('\r\n') ? '\r\n' : '\n',
    mark: marked,
  }
  return { table, style, notes: guessed ? [GUESSED] : [] }
}

/** A CSV or JSON file, whichever it is, as a table with named columns. */
async function openAny({ file, delimiter }: TableInput, hasHeader: boolean) {
  const head = (await file.slice(0, 1024).text()).trimStart()
  const isJson = /\.(json|jsonl|ndjson)$/i.test(file.name) || /^[[{]/.test(head)
  if (isJson) return openJson(file, 'cell')
  const { table, notes } = await openTable({ file, delimiter })
  const named = nameColumns(table, hasHeader)
  return { ...named, notes: [...notes, ...named.notes] }
}

async function makeChange({ hasHeader, change, ...input }: ChangeInput) {
  const { table, style, notes } = await openTable(input)
  const named = nameColumns(table, hasHeader)
  const made = changeTable(named, change)
  return {
    made,
    from: named.names,
    before: named.rows.length,
    style,
    notes: [...notes, ...made.notes],
  }
}

async function openJson(file: File, lists: ListStyle) {
  const { text, guessed } = await readText(file)
  const { value } = parseJsonOrLines(text)
  const table = jsonToTable(value, lists)
  if (!table.names.length) throw new Error('There are no records in this JSON')
  return { ...table, notes: guessed ? [GUESSED, ...table.notes] : table.notes }
}

function csvFile(rows: string[][], name: string, style: TableStyle): File {
  const tabs = style.delimiter === '\t'
  return new File([writeTable(rows, style)], `${name}.${tabs ? 'tsv' : 'csv'}`, {
    type: tabs ? 'text/tab-separated-values' : 'text/csv',
  })
}

function output(source: File, file: File, note: string, notes: (string | undefined)[]): OutputFile {
  const warning = notes.filter(Boolean).join(' ') || undefined
  return { file, sourceName: source.name, sourceSize: source.size, note, warning }
}

const formulas = (rows: string[][], style: TableStyle) =>
  style.safe ? undefined : formulaNote(rows)

export const jobs = {
  async csvToJson({ options, ...input }: TableInput & { options: CsvToJsonOptions }) {
    const { table, notes } = await openTable(input)
    const made = csvToJson(table, options)
    const lines = options.shape === 'lines'
    const file = new File(made.parts, `${baseName(input.file.name)}.${lines ? 'jsonl' : 'json'}`, {
      type: lines ? 'application/x-ndjson' : 'application/json',
    })
    return [output(input.file, file, size(made.rows, made.columns), [...notes, ...made.notes])]
  },

  async jsonToCsv({ file, lists, style }: { file: File; lists: ListStyle; style: TableStyle }) {
    const { names, rows, notes } = await openJson(file, lists)
    const all = [names, ...rows]
    const out = csvFile(all, baseName(file.name), style)
    return [output(file, out, size(rows.length, names.length), [...notes, formulas(all, style)])]
  },

  /** The start of what jsonToCsv would write. */
  async jsonPreview({ file, lists, style }: { file: File; lists: ListStyle; style: TableStyle }) {
    const { names, rows, notes } = await openJson(file, lists)
    const some = rows.slice(0, 2000)
    const text = writeTable([names, ...some], { ...style, mark: false })
    return {
      names,
      rows: rows.slice(0, PREVIEW_ROWS),
      total: rows.length,
      notes,
      text: text.slice(0, PREVIEW_CHARS + 1),
      partial: some.length < rows.length || text.length > PREVIEW_CHARS,
    }
  },

  /** One workbook out of all the files, a sheet for each. */
  async csvToExcel({
    files,
    delimiter,
    hasHeader,
    name,
  }: {
    files: File[]
    delimiter?: Delimiter
    hasHeader: boolean
    name: string
  }) {
    const several = files.length > 1
    const notes: string[] = []
    const sheets = []
    let total = 0
    for (const file of files) {
      const { table, notes: found } = await openTable({ file, delimiter })
      const named = nameColumns(table, hasHeader)
      const { sheet, notes: more } = tableToSheet(named, { name: baseName(file.name), hasHeader })
      sheets.push(sheet)
      total += named.rows.length
      const own = [...found, ...named.notes, ...more]
      if (own.length) notes.push(several ? `${file.name}: ${own.join(' ')}` : own.join(' '))
    }
    const bytes = (await writeWorkbook(sheets)) as Uint8Array<ArrayBuffer>
    const book = new File([bytes], `${name}.xlsx`, {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    })
    const note = `${count(sheets.length, 'sheet')} · ${count(total, 'row')}`
    return [
      {
        ...output(files[0], book, note, notes),
        sourceSize: files.reduce((sum, file) => sum + file.size, 0),
      },
    ]
  },

  /** `sheet` picks one by its position; left out, every sheet with cells is written. */
  async excelToCsv({ file, sheet, style }: { file: File; sheet?: number; style: TableStyle }) {
    const all = await openWorkbook(file)
    const chosen = sheet === undefined ? all : all.slice(sheet, sheet + 1)
    const full = chosen.filter((each) => each.rows.length)
    if (!full.length) throw new Error('There are no cells to write')
    const base = baseName(file.name)
    const empty = chosen.length - full.length
    return full.map((each, i) => {
      const rows = sheetToRows(each)
      const name = full.length > 1 ? `${base}-${each.name.replace(/[\\/:*?"<>|]/g, '_')}` : base
      return output(file, csvFile(rows, name, style), size(rows.length, rows[0].length), [
        i === 0 && empty
          ? `${count(empty, 'empty sheet')} ${empty === 1 ? 'was' : 'were'} left out.`
          : undefined,
        formulas(rows, style),
      ])
    })
  },

  async excelPreview({ file }: { file: File }) {
    return (await openWorkbook(file)).map((sheet) => ({
      name: sheet.name,
      total: sheet.rows.length,
      rows: sheetToRows({ ...sheet, rows: sheet.rows.slice(0, PREVIEW_ROWS + 1) }),
    }))
  },

  /** Any of the changes in table/change.ts, saved the way the file was written. */
  async changeTable(input: ChangeInput) {
    const { made, style, notes } = await makeChange(input)
    const rows = input.hasHeader ? [made.names, ...made.rows] : made.rows
    const file = csvFile(rows, `${baseName(input.file.name)}-${suffix(input.change)}`, style)
    return [output(input.file, file, made.summary, notes)]
  },

  /** Rows `from` onwards of what changeTable would save. */
  async changePreview({
    from = 0,
    count: most = PREVIEW_ROWS,
    ...input
  }: ChangeInput & {
    from?: number
    count?: number
  }) {
    const { made, from: columns, before, notes } = await makeChange(input)
    return {
      /** the columns the file has, before the change */
      columns,
      before,
      names: made.names,
      rows: made.rows.slice(from, from + most),
      total: made.rows.length,
      summary: made.summary,
      notes,
    }
  },

  async changeDelimiter({ style, ...input }: TableInput & { style: TableStyle }) {
    const { table, notes } = await openTable(input)
    const { rows, problems } = table
    const open = problems.find((p) => p.kind === 'open-quote')
    if (open) {
      notes.push(`A quote opened on line ${open.line} is never closed; all after it is one cell.`)
    }
    const file = csvFile(rows, `${baseName(input.file.name)}-converted`, style)
    const columns = rows.reduce((most, row) => Math.max(most, row.length), 0)
    return [output(input.file, file, size(rows.length, columns), [...notes, formulas(rows, style)])]
  },

  async yamlJson({ file, to, indent }: { file: File; to: 'json' | 'yaml'; indent: number }) {
    // the library is only needed here, so no other tool loads it
    const { jsonToYaml, yamlToJson } = await import('./convert/yaml')
    const { text, guessed } = await readText(file)
    const notes = guessed ? [GUESSED] : []
    let made: string
    if (to === 'json') {
      const read = yamlToJson(text)
      notes.push(...read.notes)
      made = `${printJson(read.value, { indent })}\n`
    } else {
      const written = jsonToYaml(parseJsonOrLines(text).value, indent || 2)
      notes.push(...written.notes)
      made = written.value
    }
    const type = to === 'json' ? 'application/json' : 'application/yaml'
    const out = new File([made], `${baseName(file.name)}.${to}`, { type })
    return [output(file, out, count(made.split('\n').length - 1, 'line'), notes)]
  },

  async tableToSql({
    hasHeader,
    options,
    ...input
  }: TableInput & { hasHeader: boolean; options: SqlOptions }) {
    const named = await openAny(input, hasHeader)
    const { parts, notes } = tableToSql(named, options)
    const file = new File(parts, `${baseName(input.file.name)}.sql`, { type: 'application/sql' })
    const note = size(named.rows.length, named.names.length)
    return [output(input.file, file, note, [...named.notes, ...notes])]
  },

  async jsonToTypes({ file, options }: { file: File; options: TypeOptions }) {
    const { text, guessed } = await readText(file)
    const { value, lines } = parseJsonOrLines(text)
    const made = jsonToTypes(value, options)
    const out = new File([made.text], `${baseName(file.name)}.ts`, { type: 'text/plain' })
    const types = made.text.match(/^export /gm)?.length ?? 0
    return [
      output(file, out, count(types, 'type'), [
        guessed ? GUESSED : undefined,
        lines
          ? 'The file holds one value per line, so the outer type is the list of them.'
          : undefined,
        ...made.notes,
      ]),
    ]
  },
} satisfies Record<string, (input: never) => Promise<unknown>>

/** The jobs whose result is text worth looking at before saving it. */
export type TextJob = 'yamlJson' | 'tableToSql' | 'jsonToTypes'

export interface TextStart {
  text: string
  /** there is more of it than this */
  partial: boolean
  warning?: string
}

/** Runs a job in full and hands back the start of what it wrote. */
export async function startOf(job: TextJob, input: unknown): Promise<TextStart> {
  const [{ file, warning }] = await jobs[job](input as never)
  // four bytes is the most one character takes
  const text = await file.slice(0, PREVIEW_CHARS * 4).text()
  return {
    text: text.slice(0, PREVIEW_CHARS),
    partial: text.length > PREVIEW_CHARS || file.size > PREVIEW_CHARS * 4,
    warning,
  }
}

export type Jobs = typeof jobs
export type JobName = keyof Jobs
export type JobInput<N extends JobName> = Parameters<Jobs[N]>[0]
export type JobResult<N extends JobName> = Awaited<ReturnType<Jobs[N]>>
