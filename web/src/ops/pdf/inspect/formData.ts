import type { PDFDocument } from 'pdf-lib'
import type { Delimiter } from '@/ops/office/csv'
import type { OutputFile, Progress } from '@/ops/types'
import { readFormFields } from './forms'
import { baseName } from '@/ops/names'
import { loadPdf, pdfLib } from '../core/load'

/**
 * The answers in filled PDF forms, as one table: a row per file, a column per
 * field name seen in any of them.
 */

export class FormDataError extends Error {}

/** true or false for a tick box, a list where several choices can be picked */
export type Answer = string | boolean | string[]

export interface FormRow {
  file: string
  /** keyed by the field's full name; a field this file does not have is absent */
  answers: Map<string, Answer>
  /** filled password fields whose text was left out */
  hidden: number
}

export interface FormTable {
  /** every field name, in the order the files first mention them */
  columns: string[]
  rows: FormRow[]
}

/** Stands in for what was typed in a password field. */
export const HIDDEN_ANSWER = '(password not exported)'

/** pdf-lib refuses to read an empty rich text field; as a plain one it is just empty. */
async function withPlainText(file: File, doc: PDFDocument): Promise<File> {
  const { PDFTextField } = await pdfLib()
  let changed = false
  for (const field of doc.getForm().getFields()) {
    if (!(field instanceof PDFTextField) || !field.isRichFormatted()) continue
    field.disableRichFormatting()
    changed = true
  }
  if (!changed) return file
  const bytes = await doc.save({ updateFieldAppearances: false })
  return new File([bytes as BlobPart], file.name, { type: 'application/pdf' })
}

/** The answers in one form. Buttons and signature boxes hold none, so they are left out. */
export async function readFormAnswers(file: File): Promise<FormRow> {
  const { PDFDict, PDFName, PDFOptionList, PDFTextField } = await pdfLib()
  const doc = await loadPdf(file).catch((err: Error) => {
    throw new FormDataError(err.message)
  })

  const row: FormRow = { file: file.name, answers: new Map(), hidden: 0 }
  // looked at first: asking for the form of a file without one creates it
  const acroForm = doc.catalog.lookup(PDFName.of('AcroForm'))
  if (acroForm instanceof PDFDict) {
    const xfa = acroForm.has(PDFName.of('XFA'))
    const fields = new Map(
      doc
        .getForm()
        .getFields()
        .map((f) => [f.getName(), f]),
    )
    for (const { name, kind, value } of await readFormFields(await withPlainText(file, doc))) {
      const field = fields.get(name)
      if (kind === 'checkbox') row.answers.set(name, Boolean(value))
      else if (field instanceof PDFOptionList) row.answers.set(name, field.getSelected())
      else if (kind === 'other') continue
      else if (field instanceof PDFTextField && field.isPassword() && value) {
        row.answers.set(name, HIDDEN_ANSWER)
        row.hidden++
      } else row.answers.set(name, value)
    }
    if (!row.answers.size && xfa) {
      throw new FormDataError(
        `${file.name} is an XFA form, a kind only Adobe's own programs can read`,
      )
    }
  }
  if (!row.answers.size) {
    throw new FormDataError(
      `${file.name} has no form fields to read. Its form may be printed lines only, or it was flattened`,
    )
  }
  return row
}

export function buildTable(rows: FormRow[]): FormTable {
  return { columns: [...new Set(rows.flatMap((row) => [...row.answers.keys()]))], rows }
}

/** An answer as one cell; a field the file does not have reads as empty. */
export function answerText(answer: Answer | undefined): string {
  if (answer === undefined) return ''
  if (typeof answer === 'boolean') return answer ? 'Yes' : 'No'
  return Array.isArray(answer) ? answer.join('; ') : answer
}

/**
 * Keeps a spreadsheet from running an answer as a formula.
 *
 * Whoever filled in the form chose the text, and a cell such as
 * =HYPERLINK("http://…") acts on the person who opens the table. A leading
 * apostrophe makes it plain text. The rule, applied to the first character that
 * is not a space:
 *  - = and @ are always guarded. No ordinary answer needs to start with them.
 *  - + and - are guarded only when something other than digits, spaces,
 *    currency signs and . , ( ) / % + - follows. A formula needs a letter, a
 *    quote or another sign to call a function or reach another cell, so
 *    "-12.50", "- 1,200", "+44 20 7946 0958" and "-1e5" are left as they are.
 * The full-width forms count too: some spreadsheets read them the same way.
 */
export function guardFormula(text: string): string {
  const start = text.trimStart()
  if (/^[=@＝＠]/.test(start)) return `'${text}`
  if (!/^[+\-＋－]/.test(start)) return text
  const harmless =
    /^[+\-＋－][\d\s.,()/%+\-\p{Sc}]*$/u.test(start) || /^[+-]\d+(\.\d+)?e[+-]?\d+$/i.test(start)
  return harmless ? text : `'${text}`
}

function csvCell(text: string): string {
  // PDF forms break lines with a bare CR, which not every spreadsheet accepts
  const cell = guardFormula(text.replace(/\r\n?/g, '\n'))
  return /[",;\t\n]|^\s|\s$/.test(cell) ? `"${cell.replace(/"/g, '""')}"` : cell
}

export const FILE_COLUMN = 'File name'

export function tableToCsv(table: FormTable, delimiter: Delimiter = ','): string {
  const lines = [
    [FILE_COLUMN, ...table.columns],
    ...table.rows.map((row) => [
      row.file,
      ...table.columns.map((name) => answerText(row.answers.get(name))),
    ]),
  ]
  // Excel takes a CSV for the local 8-bit alphabet unless it starts with this mark
  return `\uFEFF${lines.map((cells) => cells.map(csvCell).join(delimiter)).join('\r\n')}\r\n`
}

/** Answers exactly as given: no apostrophes, and only the fields each file has. */
export function tableToJson(table: FormTable): string {
  const files = table.rows.map((row) => ({
    file: row.file,
    answers: Object.fromEntries(row.answers),
  }))
  return `${JSON.stringify(files, null, 2)}\n`
}

export interface FormDataParams {
  format: 'csv' | 'json'
  delimiter: Delimiter
}

export async function exportFormData(
  files: File[],
  params: FormDataParams,
  onProgress?: Progress,
): Promise<{ table: FormTable; output: OutputFile }> {
  const rows: FormRow[] = []
  const failed: string[] = []
  for (const [i, file] of files.entries()) {
    onProgress?.(i, files.length, file.name)
    try {
      rows.push(await readFormAnswers(file))
    } catch (err) {
      failed.push(
        err instanceof FormDataError ? err.message : `${file.name} has a form that is damaged`,
      )
    }
  }
  if (!rows.length) {
    throw new FormDataError(
      failed.length === 1 ? failed[0] : `None of the files worked. ${failed.join(' · ')}`,
    )
  }

  const table = buildTable(rows)
  const json = params.format === 'json'
  const text = json ? tableToJson(table) : tableToCsv(table, params.delimiter)
  const name = files.length === 1 ? `${baseName(files[0].name)}-answers` : 'form-answers'
  onProgress?.(files.length, files.length, 'Done')
  return {
    table,
    output: {
      file: new File([text], `${name}.${params.format}`, {
        type: json ? 'application/json' : 'text/csv',
      }),
      sourceName: files.map((f) => f.name).join(' + '),
      sourceSize: files.reduce((n, f) => n + f.size, 0),
      note: `${rows.length} row${rows.length === 1 ? '' : 's'}, ${table.columns.length} field${table.columns.length === 1 ? '' : 's'}`,
      warning: failed.length
        ? `Skipped ${failed.length === 1 ? 'one file' : `${failed.length} files`}. ${failed.join(' · ')}`
        : undefined,
    },
  }
}
