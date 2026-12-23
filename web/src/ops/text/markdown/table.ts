import { count } from '../../dev/made'
import { readTable } from '../../data/table/read'
import { parseRich } from './parse'
import { escapeCell, writeTable } from './write'
import type { Align } from '../../office/markdown'

export interface MarkdownTableOptions {
  align: 'keep' | Align
  /** the first row holds the names of the columns */
  heading: boolean
}

export interface MarkdownTable {
  text: string
  notes: string[]
  rows: number
  columns: number
  from: 'markdown' | 'table'
}

const RULE = /^\|?\s*:?-+:?\s*(?:\|\s*:?-+:?\s*)*\|?\s*$/
/** The indent, the quote marks or the list mark a table stands behind. */
const leadOf = (line: string) => /^\s*(?:>\s*)*(?:(?:[-*+]|\d{1,9}[.)])\s+(?=\|))?/.exec(line)![0]

/** Cells of a Markdown row, as they are written. */
function cellsOf(line: string): string[] {
  const cells: string[] = []
  const text = line.trim().replace(/^\|/, '')
  let from = 0
  for (let i = 0; i < text.length; i++) {
    if (text[i] === '\\') i++
    else if (text[i] === '|') {
      cells.push(text.slice(from, i).trim())
      from = i + 1
    }
  }
  // after a closing | there is nothing, not even an empty cell
  if (from < text.length) cells.push(text.slice(from).trim())
  return cells
}

/** Lines up every table in a Markdown text and leaves the rest alone. */
function tidyTables(text: string, align: MarkdownTableOptions['align']) {
  const lines = text.split('\n')
  const out: string[] = []
  let tables = 0
  let rows = 0
  let columns = 0
  let fence = ''
  let list = false
  let wider = 0
  for (let i = 0; i < lines.length; i++) {
    const mark = /^[\s>]*(`{3,}|~{3,})/.exec(lines[i])?.[1]
    if (mark && (!fence || (mark[0] === fence[0] && mark.length >= fence.length)))
      fence = fence ? '' : mark
    // four spaces are code, unless a list is what sets the line in
    if (/^\s{0,3}(?:[-*+]|\d{1,9}[.)])\s/.test(lines[i])) list = true
    else if (/^\S/.test(lines[i])) list = false
    const code = fence || (!list && /^(?: {4}|\t)/.test(lines[i]))
    const rule = lines[i + 1]
    const head =
      !code &&
      lines[i].includes('|') &&
      rule?.includes('-') &&
      RULE.test(rule.slice(leadOf(rule).length))
    const names = head ? cellsOf(lines[i].slice(leadOf(lines[i]).length)) : []
    const rules = head ? cellsOf(rule.slice(leadOf(rule).length)) : []
    if (!head || names.length !== rules.length) {
      out.push(lines[i])
      continue
    }
    const body: string[][] = []
    let end = i + 2
    for (; end < lines.length && lines[end].trim() && lines[end].includes('|'); end++)
      body.push(cellsOf(lines[end].slice(leadOf(lines[end]).length)))
    const own = rules.map((cell) =>
      cell.endsWith(':')
        ? cell.startsWith(':')
          ? 'center'
          : 'right'
        : cell.startsWith(':')
          ? 'left'
          : undefined,
    )
    // a row with more cells than the heading would lose them
    const most = Math.max(names.length, ...body.map((row) => row.length))
    if (most > names.length) wider++
    while (names.length < most) names.push('')
    while (own.length < most) own.push(undefined)
    const lead = leadOf(lines[i])
    const below = lead.replace(/[^\s>]/g, ' ')
    const made = writeTable(names, body, align === 'keep' ? own : names.map(() => align))
    out.push(...made.split('\n').map((line, n) => (n ? below : lead) + line))
    tables++
    rows += body.length
    columns = Math.max(columns, names.length)
    i = end - 1
  }
  return { text: out.join('\n'), tables, rows, columns, wider }
}

export function markdownTable(source: string, options: MarkdownTableOptions): MarkdownTable {
  const { align } = options
  const windows = source.includes('\r\n')
  const text = source.replace(/\r\n?/g, '\n')
  const tidy = tidyTables(text, align)
  if (tidy.tables) {
    return {
      text: windows ? tidy.text.replaceAll('\n', '\r\n') : tidy.text,
      notes: [
        ...(tidy.tables > 1 ? [`${tidy.tables} tables lined up.`] : []),
        ...(tidy.wider
          ? ['A row had more cells than the heading, so there is now a column without a name.']
          : []),
      ],
      rows: tidy.rows,
      columns: tidy.columns,
      from: 'markdown',
    }
  }
  const { rows: all, problems } = readTable(text)
  const rows = all.filter((row) => row.some((cell) => cell.trim()))
  if (!rows.length) throw new Error('There is no table in it')
  const width = Math.max(...rows.map((row) => row.length))
  const cell = (value: string) => escapeCell(escapeMarks(value.trim())).replace(/\s*\n\s*/g, '<br>')
  const full = rows.map((row) => Array.from({ length: width }, (_, i) => cell(row[i] ?? '')))
  const head = options.heading ? full[0] : full[0].map((_, i) => `Column ${i + 1}`)
  const body = options.heading ? full.slice(1) : full
  const uneven = rows.filter((row) => row.length !== width).length
  const notes: string[] = []
  if (width === 1) {
    notes.push('Only one column was found. Cells are parted by a tab, a comma, a semicolon or |.')
  }
  if (uneven)
    notes.push(`${count(uneven, 'row')} had fewer cells than the others, and got empty ones.`)
  if (problems.some(({ kind }) => kind === 'open-quote'))
    notes.push('A quote in it is never closed, so check the last rows.')
  // numbers read best on the right
  const numeric = (i: number) => {
    const cells = body.map((row) => row[i]).filter(Boolean)
    return cells.length > 0 && cells.every((each) => /^[-+]?[$€£₹]?[\d,]*\.?\d+\s?%?$/.test(each))
  }
  const own = head.map((_, i) => (align !== 'keep' ? align : numeric(i) ? 'right' : undefined))
  return {
    text: `${writeTable(head, body, own)}\n`,
    notes,
    rows: body.length,
    columns: width,
    from: 'table',
  }
}

/** A cell is data, so a * in it should show as one; it is only escaped where it would not. */
function escapeMarks(value: string): string {
  const [block] = parseRich(`x ${value}`)
  const plain =
    block?.kind === 'paragraph' &&
    block.spans.every(
      (s) => !s.html && !s.code && !s.bold && !s.italic && !s.strike && s.src === undefined,
    ) &&
    block.spans.map((s) => s.text).join('') === `x ${value}`
  return plain ? value : value.replace(/[\\`*_[\]<~&]/g, '\\$&')
}
