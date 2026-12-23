import { baseName } from '../names'
import { writeWorkbook } from '../office/xlsx'
import type { OutputFile } from '../types'
import { chartData, describeColumns, type ChartOptions } from './chart/data'
import { csvToJson, type CsvToJsonOptions } from './convert/csvJson'
import { jsonToTable, type ListStyle } from './convert/jsonTable'
import { openWorkbook, sheetToRows } from './convert/sheetTable'
import { sampleRows, type SampleOptions } from './convert/sample'
import { tableToSql, type SqlOptions } from './convert/sql'
import { tableToSheet } from './convert/tableSheet'
import { jsonToTypes, type TypeOptions } from './convert/typescript'
import { CHANGE_NAMES, changeRows, compareJson, type JsonCompareOptions } from './json/compare'
import { escapeText, unescapeText, type EscapeOptions } from './json/escape'
import { flattenJson, unflattenJson, type FlattenOptions } from './json/flatten'
import { parseJsonOrLines } from './json/lines'
import type { Json, JsonText } from './json/parse'
import { printJson, type JsonStyle } from './json/print'
import { branches, kindOfJson, pathOf, searchJson, sizeOf, valueAt } from './json/tree'
import { readText } from './source'
import { changeTable, type Change } from './table/change'
import { compareTables, guessKey, type CompareOptions } from './table/compare'
import { nameColumns, quoteNotes } from './table/header'
import { mergeTables, type MergeOptions } from './table/merge'
import { PROFILE_NAMES, profileRows, profileTable } from './table/profile'
import { readTable, type Delimiter, type LineEnding, type TableText } from './table/read'
import { splitTable, type SplitOptions } from './table/split'
import { validateTable } from './table/validate'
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

/** For files Klyro makes up itself; the mark has Excel show every letter properly. */
const REPORT: TableStyle = { delimiter: ',', mark: true }

/** Rows handed back for a preview; the page shows no more than this. */
const PREVIEW_ROWS = 50
const PREVIEW_CHARS = 20_000

/** What the saved file's name ends in. */
function suffix(change: Change): string {
  if (change.kind === 'dedupe') return change.options.show
  return { view: 'rows', clean: 'clean', columns: 'columns' }[change.kind]
}

const count = (n: number, word: string) => `${n.toLocaleString('en')} ${word}${n === 1 ? '' : 's'}`
const size = (rows: number, columns: number) =>
  `${count(rows, 'row')} · ${count(columns, 'column')}`

/** The way most rows end, so the file is handed back as it came. */
function commonEnding(endings: TableText['endings']): LineEnding {
  const all = Object.entries(endings ?? {}) as [LineEnding, number][]
  return all.reduce((most, each) => (each[1] > most[1] ? each : most), ['\n', 0])[0]
}

async function openTable({ file, delimiter }: TableInput) {
  const decoded = await readText(file)
  const { text, marked, note } = decoded
  const table = readTable(text, delimiter)
  if (!table.rows.length) throw new Error('There is nothing in this file')
  // how it was written, for tools that hand the same kind of file back
  const style: TableStyle = {
    delimiter: table.delimiter,
    lineEnding: commonEnding(table.endings),
    mark: marked,
  }
  return { table, style, decoded, notes: note ? [note] : [] }
}

/** A CSV or JSON file, whichever it is, as a table with named columns. */
async function openAny({ file, delimiter }: TableInput, hasHeader: boolean) {
  const head = (await file.slice(0, 1024).text()).trimStart()
  const ending = /\.(json|jsonl|ndjson|csv|tsv|tab)$/i.exec(file.name)?.[1].toLowerCase()
  // without a telling name: [id],name is a table, and anything else in brackets is JSON
  const isJson = ending
    ? ending.includes('json')
    : /^\{/.test(head) || (/^\[/.test(head) && !/^\[[^[\]{"\n]*\]\s*[,;\t|]/.test(head))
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

interface MergeInput {
  files: File[]
  delimiter?: Delimiter
  hasHeader: boolean
  options: MergeOptions
}

async function openMerge({ files, delimiter, hasHeader, options }: MergeInput) {
  const sources = []
  const notes: string[] = []
  let style: TableStyle | undefined
  for (const file of files) {
    const opened = await openTable({ file, delimiter }).catch((err: unknown) => {
      throw new Error(`${file.name}: ${err instanceof Error ? err.message : err}`)
    })
    style ??= opened.style
    const table = nameColumns(opened.table, hasHeader)
    sources.push({ file: file.name, table })
    for (const note of [...opened.notes, ...table.notes]) notes.push(`${file.name}: ${note}`)
  }
  const made = mergeTables(sources, options)
  return { sources, made, style: style!, notes: [...made.notes, ...notes] }
}

async function openSplit({
  hasHeader,
  options,
  ...input
}: TableInput & { hasHeader: boolean; options: SplitOptions }) {
  const { table, style, notes } = await openTable(input)
  const named = nameColumns(table, hasHeader)
  return { named, style, parts: splitTable(named, options), notes: [...notes, ...named.notes] }
}

/** Says where keys are repeated, since most programs drop all but the last. */
function repeatNote(repeats: JsonText['repeats']): string | undefined {
  if (!repeats.length) return undefined
  const [{ key, line, column }] = repeats
  const more = repeats.length - 1
  return `The key "${key}" is repeated in one object (line ${line}, column ${column})${more ? `, and so ${more === 1 ? 'is 1 more' : `are ${more.toLocaleString('en')} more`}` : ''}. Most programs read only the last.`
}

/**
 * The value a tree is being shown of. Its worker stays for as long as the file
 * is open, and reading a large file again for every branch would be slow.
 */
let open: ({ id: string } & JsonText) | undefined

async function openTree({ id, file }: TreeInput): Promise<Json> {
  if (open?.id !== id) {
    const { text } = await readText(file)
    open = { id, ...parseJsonOrLines(text) }
  }
  return open.value
}

export interface TreeInput {
  /** the same for every question about the same file */
  id: string
  file: File
}

async function openJsonPair(files: File[], options: JsonCompareOptions) {
  if (files.length !== 2) throw new Error('Comparing needs exactly two files')
  const values = []
  const notes: string[] = []
  for (const file of files) {
    const { text } = await readText(file)
    try {
      const { value, repeats } = parseJsonOrLines(text)
      values.push(value)
      const note = repeatNote(repeats)
      if (note) notes.push(`${file.name}: ${note}`)
    } catch (err) {
      throw new Error(`${file.name}: ${err instanceof Error ? err.message : err}`)
    }
  }
  return { changes: compareJson(values[0], values[1], options), notes }
}

export type SampleFormat = 'csv' | 'json' | 'lines'

function writeSample(options: SampleOptions, format: SampleFormat): string {
  const names = options.columns.map(({ name }) => name)
  const rows = sampleRows(options)
  if (format === 'csv') {
    const cells = rows.map((row) =>
      row.map((cell) => (typeof cell === 'string' ? cell : printJson(cell, { indent: 0 }))),
    )
    return writeTable([names, ...cells], REPORT)
  }
  const records = rows.map((row): Json => ({
    kind: 'object',
    entries: row.map((cell, i) => [names[i], cell]),
  }))
  return format === 'json'
    ? `${printJson(records, { indent: 2 })}\n`
    : records.map((record) => `${printJson(record, { indent: 0 })}\n`).join('')
}

export interface SchemaPair {
  files: File[]
  /** which of the two is the schema; left out, it is worked out */
  schemaAt?: 0 | 1
}

/** The data and its schema, whichever order they come in. */
async function openSchemaPair({ files, schemaAt }: SchemaPair) {
  if (files.length !== 2) throw new Error('Checking needs the data and a schema: two files')
  const values = []
  for (const file of files) {
    const { text } = await readText(file)
    try {
      values.push(parseJsonOrLines(text).value)
    } catch (err) {
      throw new Error(`${file.name}: ${err instanceof Error ? err.message : err}`)
    }
  }
  const { checkSchema, hasLongNumbers, schemaScore } = await import('./json/schema')
  const scores = values.map(
    (value, i) => schemaScore(value) + (/schema/i.test(files[i].name) ? 5 : 0),
  )
  // the data first is what the page asks for, so that is how a tie is read
  const at = schemaAt ?? (scores[0] > scores[1] ? 0 : 1)
  const [data, schema] = at === 0 ? values.toReversed() : values
  return {
    problems: checkSchema(data, schema),
    schemaAt: at,
    data: files[1 - at].name,
    schema: files[at].name,
    notes: values.some(hasLongNumbers)
      ? ['Numbers of more than about 16 digits are compared by their first 16 only.']
      : [],
  }
}

interface CompareInput {
  files: File[]
  delimiter?: Delimiter
  /** keys left out are guessed */
  options: Omit<CompareOptions, 'keys'> & { keys?: string[] }
}

async function openCompare({ files, delimiter, options }: CompareInput) {
  if (files.length !== 2) throw new Error('Comparing needs exactly two files')
  const opened = []
  for (const file of files) {
    const { table, style, notes } = await openTable({ file, delimiter }).catch((err: unknown) => {
      throw new Error(`${file.name}: ${err instanceof Error ? err.message : err}`)
    })
    const named = nameColumns(table, true)
    const all = [...notes, ...named.notes].map((note) => `${file.name}: ${note}`)
    opened.push({ named, style, notes: all })
  }
  const [before, after] = opened
  const keys = options.keys ?? guessKey(before.named, after.named)
  const made = compareTables(before.named, after.named, { ...options, keys })
  return {
    made,
    keys,
    style: before.style,
    notes: [...made.notes, ...before.notes, ...after.notes],
  }
}

async function openJson(file: File, lists: ListStyle) {
  const { text, note: read } = await readText(file)
  const { value } = parseJsonOrLines(text)
  const table = jsonToTable(value, lists)
  if (!table.names.length) throw new Error('There are no records in this JSON')
  return { ...table, notes: read ? [read, ...table.notes] : table.notes }
}

/** With a variable in front, so that it works as it is: data[0].name, data.users. */
const codePath = (path: string) => path && (path.startsWith('[') ? `data${path}` : `data.${path}`)

const unsolvedNote = (cells: number) =>
  `${count(cells, 'formula')} ${cells === 1 ? 'was' : 'were'} saved without a result and ${cells === 1 ? 'is' : 'are'} empty here. Open the workbook in Excel and save it once to fill ${cells === 1 ? 'it' : 'them'} in.`

function csvFile(
  rows: string[][],
  name: string,
  style: TableStyle,
  isBlankLine?: (row: number) => boolean,
): File {
  const tabs = style.delimiter === '\t'
  return new File([writeTable(rows, style, isBlankLine)], `${name}.${tabs ? 'tsv' : 'csv'}`, {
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
    let failure: unknown
    for (const file of files) {
      try {
        const { table, notes: found } = await openTable({ file, delimiter })
        const named = nameColumns(table, hasHeader)
        const { sheet, notes: more } = tableToSheet(named, { name: baseName(file.name), hasHeader })
        sheets.push(sheet)
        total += named.rows.length
        const own = [...found, ...named.notes, ...more]
        if (own.length) notes.push(several ? `${file.name}: ${own.join(' ')}` : own.join(' '))
      } catch (err) {
        failure = err
        notes.push(`Skipped ${file.name}: ${err instanceof Error ? err.message : err}.`)
      }
    }
    if (!sheets.length) throw failure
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
      return output(
        file,
        csvFile(rows, name, style),
        `${count(rows.length, 'line')} · ${count(rows[0].length, 'column')}`,
        [
          each.unsolved ? unsolvedNote(each.unsolved) : undefined,
          each.hidden ? 'This sheet is hidden in the workbook.' : undefined,
          i === 0 && empty
            ? `${count(empty, 'empty sheet')} ${empty === 1 ? 'was' : 'were'} left out.`
            : undefined,
          formulas(rows, style),
        ],
      )
    })
  },

  async excelPreview({ file }: { file: File }) {
    return (await openWorkbook(file)).map((sheet) => ({
      name: sheet.name,
      hidden: Boolean(sheet.hidden),
      note: sheet.unsolved ? unsolvedNote(sheet.unsolved) : undefined,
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

  /** All the files in one, written the way the first of them is. */
  async mergeTables(input: MergeInput) {
    const { made, style, notes } = await openMerge(input)
    // joined on a column, or stacked by place, the names are still wanted
    const rows = input.hasHeader ? [made.names, ...made.rows] : made.rows
    const file = csvFile(rows, 'merged', style)
    const note = size(made.rows.length, made.names.length)
    const sourceSize = input.files.reduce((sum, each) => sum + each.size, 0)
    return [{ ...output(input.files[0], file, note, notes), sourceSize }]
  },

  async mergePreview(input: MergeInput) {
    const { sources, made, notes } = await openMerge(input)
    return {
      columns: sources.map(({ table }) => table.names),
      names: made.names,
      rows: made.rows.slice(0, PREVIEW_ROWS),
      total: made.rows.length,
      notes,
    }
  },

  /** The names of the columns in each file, to choose a join from. */
  async mergeColumns({ files, delimiter, hasHeader }: Omit<MergeInput, 'options'>) {
    const all = []
    for (const file of files) {
      const { table } = await openTable({ file, delimiter })
      all.push(nameColumns(table, hasHeader).names)
    }
    return all
  },

  async splitTable(input: Parameters<typeof openSplit>[0]) {
    const { named, style, parts, notes } = await openSplit(input)
    const base = baseName(input.file.name)
    return parts.map(({ label, rows }, i) => {
      const all = input.hasHeader ? [named.names, ...rows] : rows
      return output(
        input.file,
        csvFile(all, `${base}-${label}`, style),
        count(rows.length, 'row'),
        i ? [] : notes,
      )
    })
  },

  async splitPreview(input: Parameters<typeof openSplit>[0]) {
    const { named, parts, notes } = await openSplit(input)
    return {
      columns: named.names,
      total: named.rows.length,
      parts: parts.map(({ label, rows }) => ({ label, rows: rows.length })),
      notes,
    }
  },

  /** The report as a CSV of its own. */
  async validateTable({ hasHeader, ...input }: TableInput & { hasHeader: boolean }) {
    const { table, decoded } = await openTable(input)
    const { findings } = validateTable(decoded, table, hasHeader)
    const rows = [['line', 'problem'], ...findings.map((f) => [String(f.line), f.problem])]
    const file = csvFile(rows, `${baseName(input.file.name)}-report`, REPORT)
    const note = findings.length ? count(findings.length, 'problem') : 'No problems found'
    return [output(input.file, file, note, [])]
  },

  async validatePreview({ hasHeader, ...input }: TableInput & { hasHeader: boolean }) {
    const { table, decoded } = await openTable(input)
    const { facts, findings } = validateTable(decoded, table, hasHeader)
    return { facts, total: findings.length, findings: findings.slice(0, PREVIEW_ROWS * 4) }
  },

  /** One row about every column. */
  async analyseTable({ hasHeader, ...input }: TableInput & { hasHeader: boolean }) {
    const { table, notes } = await openTable(input)
    const named = nameColumns(table, hasHeader)
    const rows = [PROFILE_NAMES, ...profileRows(profileTable(named))]
    const file = csvFile(rows, `${baseName(input.file.name)}-analysis`, REPORT)
    const note = size(named.rows.length, named.names.length)
    return [output(input.file, file, note, [...notes, ...named.notes])]
  },

  async analysePreview({ hasHeader, ...input }: TableInput & { hasHeader: boolean }) {
    const { table, notes } = await openTable(input)
    const named = nameColumns(table, hasHeader)
    const profiles = profileTable(named)
    return { total: named.rows.length, profiles, notes: [...notes, ...named.notes] }
  },

  async chartData({
    hasHeader,
    options,
    ...input
  }: TableInput & { hasHeader: boolean; options: ChartOptions }) {
    const { table, notes } = await openTable(input)
    const named = nameColumns(table, hasHeader)
    const columns = describeColumns(named)
    // the columns are worth having even when these options draw nothing
    try {
      const data = chartData(named, columns, options)
      return { columns, data: { ...data, notes: [...data.notes, ...notes, ...named.notes] } }
    } catch (err) {
      return { columns, problem: err instanceof Error ? err.message : String(err) }
    }
  },

  /** What changed from the first file to the second, as a table. */
  async compareTables(input: CompareInput) {
    const { made, style, notes } = await openCompare(input)
    const rows = [made.names, ...made.rows]
    const file = csvFile(rows, 'comparison', { ...style, mark: true })
    const note = `${count(made.added, 'row')} added · ${made.removed.toLocaleString('en')} removed · ${made.changed.toLocaleString('en')} changed`
    return [output(input.files[1], file, note, [...notes, formulaNote(rows, false)])]
  },

  async comparePreview(input: CompareInput) {
    const { made, keys, notes } = await openCompare(input)
    const { names, rows, added, removed, changed, same } = made
    return {
      names,
      rows: rows.slice(0, PREVIEW_ROWS * 2),
      total: rows.length,
      counts: { added, removed, changed, same },
      keys,
      notes,
    }
  },

  async changeDelimiter({ style, ...input }: TableInput & { style: TableStyle }) {
    const { table, notes } = await openTable(input)
    const { rows, problems } = table
    notes.push(...quoteNotes(problems))
    const file = csvFile(
      rows,
      `${baseName(input.file.name)}-converted`,
      style,
      (i) => !table.quotedBlanks?.has(i),
    )
    const columns = rows.reduce((most, row) => Math.max(most, row.length), 0)
    return [output(input.file, file, size(rows.length, columns), [...notes, formulas(rows, style)])]
  },

  async formatJson({ file, style }: { file: File; style: JsonStyle }) {
    const { text, note: read } = await readText(file)
    const { value, repeats, lines } = parseJsonOrLines(text)
    const notes = [read, repeatNote(repeats)]
    let made: string
    let ending = 'json'
    if (lines && !style.indent) {
      // one value per line is as small as this kind of file gets
      ending = 'jsonl'
      made = (value as Json[]).map((each) => `${printJson(each, style)}\n`).join('')
    } else {
      if (lines) notes.push('The file holds one value per line; laid out, they become one list.')
      made = `${printJson(value, style)}\n`
    }
    const out = new File(
      [made],
      `${baseName(file.name)}-${style.indent ? 'tidy' : 'min'}.${ending}`,
      {
        type: ending === 'json' ? 'application/json' : 'application/x-ndjson',
      },
    )
    return [output(file, out, count(made.split('\n').length - 1, 'line'), notes)]
  },

  /** Reads the file, and says how much its outermost value holds. */
  async treeRoot(input: TreeInput) {
    const root = await openTree(input)
    const kind = kindOfJson(root)
    return {
      size: sizeOf(root),
      holds: kind === 'object' || kind === 'list',
      note: repeatNote(open?.repeats ?? []),
    }
  },

  /** What is inside a value, `count` at a time. */
  async treeBranches({
    at,
    from,
    count: most,
    ...input
  }: TreeInput & { at: number[]; from: number; count: number }) {
    return branches(await openTree(input), at, from, most)
  },

  async treeSearch({ text, ...input }: TreeInput & { text: string }) {
    return searchJson(await openTree(input), text, 100)
  },

  /** One value in full, for looking at and copying. */
  async treeValue({ at, ...input }: TreeInput & { at: number[] }) {
    const root = await openTree(input)
    const text = printJson(valueAt(root, at), { indent: 2 })
    return {
      path: codePath(pathOf(root, at)),
      text: text.slice(0, PREVIEW_CHARS),
      partial: text.length > PREVIEW_CHARS,
    }
  },

  async treeSave({ at, ...input }: TreeInput & { at: number[] }) {
    const root = await openTree(input)
    const text = `${printJson(valueAt(root, at), { indent: 2 })}\n`
    const label = (
      pathOf(root, at)
        .split(/[^\p{L}\p{M}\p{N}]+/u)
        .filter(Boolean)
        .join('-') || 'all'
    ).slice(0, 60)
    const out = new File([text], `${baseName(input.file.name)}-${label}.json`, {
      type: 'application/json',
    })
    return [output(input.file, out, count(text.split('\n').length - 1, 'line'), [])]
  },

  async compareJson({ files, options }: { files: File[]; options: JsonCompareOptions }) {
    const { changes, notes } = await openJsonPair(files, options)
    const rows = [CHANGE_NAMES, ...changeRows(changes)]
    const file = csvFile(rows, 'json-differences', REPORT)
    return [output(files[1], file, count(changes.length, 'difference'), notes)]
  },

  async compareJsonPreview({ files, options }: { files: File[]; options: JsonCompareOptions }) {
    const { changes, notes } = await openJsonPair(files, options)
    const counts = { added: 0, removed: 0, changed: 0 }
    for (const { kind } of changes) counts[kind]++
    return {
      counts,
      total: changes.length,
      rows: changeRows(changes.slice(0, PREVIEW_ROWS * 2)),
      notes,
    }
  },

  async flattenJson({
    file,
    options,
    back,
  }: {
    file: File
    options: FlattenOptions
    /** from flat to nested */
    back: boolean
  }) {
    const { text, note: read } = await readText(file)
    const { value } = parseJsonOrLines(text)
    const made = back ? unflattenJson(value, options.separator) : flattenJson(value, options)
    const written = `${printJson(made.value, { indent: 2 })}\n`
    const out = new File([written], `${baseName(file.name)}-${back ? 'nested' : 'flat'}.json`, {
      type: 'application/json',
    })
    const notes = [read, ...made.notes]
    return [output(file, out, count(written.split('\n').length - 1, 'line'), notes)]
  },

  async escapeJson({ file, options, back }: { file: File; options: EscapeOptions; back: boolean }) {
    const { text, note: read } = await readText(file)
    const made = back ? unescapeText(text) : escapeText(text, options)
    // a file is UTF-8, and that has no way to write half of a pair
    const halves = /\p{Cs}/u.test(made)
      ? 'Part of the text is half of an emoji code, which a file cannot hold; it is saved as \uFFFD.'
      : undefined
    const out = new File([made], `${baseName(file.name)}-${back ? 'text' : 'escaped'}.txt`, {
      type: 'text/plain',
    })
    return [output(file, out, count([...made].length, 'character'), [read, halves])]
  },

  async sampleData({
    options,
    format,
  }: {
    options: SampleOptions
    format: SampleFormat
  }): Promise<OutputFile[]> {
    const text = writeSample(options, format)
    const out = new File([text], `sample.${format === 'lines' ? 'jsonl' : format}`, {
      type: { csv: 'text/csv', json: 'application/json', lines: 'application/x-ndjson' }[format],
    })
    const note = size(options.rows, options.columns.length)
    return [{ file: out, sourceName: 'sample data', sourceSize: 0, note }]
  },

  async makeSchema({ file, strict }: { file: File; strict: boolean }) {
    const { makeSchema } = await import('./json/schema')
    const { text, note: read } = await readText(file)
    const { value, lines } = parseJsonOrLines(text)
    const made = `${printJson(makeSchema(value, { strict }), { indent: 2 })}\n`
    const out = new File([made], `${baseName(file.name)}.schema.json`, {
      type: 'application/schema+json',
    })
    return [
      output(file, out, count(made.split('\n').length - 1, 'line'), [
        read,
        lines
          ? 'The file holds one value per line, so the schema is for the list of them.'
          : undefined,
      ]),
    ]
  },

  async checkSchema(input: SchemaPair) {
    const { files } = input
    const { problems, notes } = await openSchemaPair(input)
    const rows = [['where', 'problem'], ...problems.map((p) => [p.path, p.problem])]
    const file = csvFile(rows, 'schema-problems', REPORT)
    const note = problems.length ? count(problems.length, 'problem') : 'No problems found'
    return [output(files[0], file, note, notes)]
  },

  async schemaPreview(input: SchemaPair) {
    const { problems, ...pair } = await openSchemaPair(input)
    return { ...pair, problems: problems.slice(0, PREVIEW_ROWS * 4), total: problems.length }
  },

  async yamlJson({ file, to, indent }: { file: File; to: 'json' | 'yaml'; indent: number }) {
    // the library is only needed here, so no other tool loads it
    const { jsonToYaml, yamlToJson } = await import('./convert/yaml')
    const { text, note: read } = await readText(file)
    const notes = read ? [read] : []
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
    const { text, note: read } = await readText(file)
    const { value, lines } = parseJsonOrLines(text)
    const made = jsonToTypes(value, options)
    const out = new File([made.text], `${baseName(file.name)}.ts`, { type: 'text/plain' })
    const types = made.text.match(/^export /gm)?.length ?? 0
    return [
      output(file, out, count(types, 'type'), [
        read,
        lines
          ? 'The file holds one value per line, so the outer type is the list of them.'
          : undefined,
        ...made.notes,
      ]),
    ]
  },
} satisfies Record<string, (input: never) => Promise<unknown>>

/** The jobs whose result is text worth looking at before saving it. */
export type TextJob =
  | 'escapeJson'
  | 'flattenJson'
  | 'formatJson'
  | 'makeSchema'
  | 'sampleData'
  | 'yamlJson'
  | 'tableToSql'
  | 'jsonToTypes'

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
