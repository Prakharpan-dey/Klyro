import { elements, liftOut, plainText, unzipParts, type XmlElement } from './ooxml'
import type { Paragraph } from './layout'
import type { CellValue, Sheet } from './xlsx'

/**
 * A reader for OpenDocument text and spreadsheets.
 *
 * ODF is the same idea as Office Open XML — a zip of XML — so the zip and
 * scanning helpers in `ooxml.ts` carry straight over and no parser library is
 * needed. The two halves of this file feed different renderers: a document
 * becomes paragraphs for `paragraphsToPdf`, a spreadsheet becomes sheets for
 * the table renderer the Excel tool already uses.
 */

/** A cell or row can say it repeats; a run at the end of a row often claims hundreds. */
const MAX_REPEAT = 256

function repeatCount(raw: string | undefined): number {
  const n = Number(raw ?? '1')
  if (!Number.isFinite(n) || n < 1) return 1
  return Math.min(Math.floor(n), MAX_REPEAT)
}

export async function readOdfContent(file: File): Promise<string> {
  const parts = await unzipParts(file)
  return parts.get('content.xml') ?? ''
}

/* ── text documents ────────────────────────────────────────────── */

function headingStyle(level: string | undefined): Paragraph['style'] {
  if (level === '1') return 'h1'
  if (level === '2') return 'h2'
  return 'h3'
}

interface OdtStyle {
  hidden: boolean
  /** starts on a new page, or is followed by one */
  before: boolean
  after: boolean
}

/** What styles say beyond how text looks; each takes over what its parent says. */
function readOdtStyles(...sources: string[]): (name: string | undefined) => OdtStyle {
  const known = new Map<string, XmlElement>()
  for (const style of sources.flatMap((xml) => elements(xml, 'style:style'))) {
    known.set(style.attrs['style:name'] ?? '', style)
  }
  const read = new Map<string, OdtStyle>()
  const styleOf = (name = ''): OdtStyle => {
    const done = read.get(name)
    if (done) return done
    const style = known.get(name)
    const plain = { hidden: false, before: false, after: false }
    // set before looking at the parent, so that two that name each other come to an end
    read.set(name, plain)
    if (!style) return plain
    const parent = styleOf(style.attrs['style:parent-style-name'])
    const says = (attribute: string) =>
      new RegExp(`\\s${attribute}="([^"]*)"`).exec(style.inner)?.[1]
    const own = (attribute: string, value: string, inherited: boolean) => {
      const said = says(attribute)
      return said === undefined ? inherited : said === value
    }
    const result = {
      hidden: own('text:display', 'none', parent.hidden),
      // a page of another kind has to begin somewhere too
      before:
        own('fo:break-before', 'page', parent.before) ||
        Boolean(style.attrs['style:master-page-name']),
      after: own('fo:break-after', 'page', parent.after),
    }
    read.set(name, result)
    return result
  }
  return styleOf
}

/** Takes out the stretches and sections that are set not to be seen. */
function dropHidden(xml: string, styleOf: (name: string | undefined) => OdtStyle): string {
  const tags = /<(\/?)(text:span|text:section|text:hidden-text)(\s[^>]*?)?(\/?)>/g
  const attr = (raw: string, name: string) => new RegExp(`\\s${name}="([^"]*)"`).exec(raw)?.[1]
  const open: boolean[] = []
  let out = ''
  let from = 0
  let depth = 0
  for (const match of xml.matchAll(tags)) {
    const [whole, closes, name, raw = '', empty] = match
    if (empty) continue
    if (closes) {
      if (open.pop() && --depth === 0) from = match.index + whole.length
      continue
    }
    const hides =
      name === 'text:span'
        ? styleOf(attr(raw, 'text:style-name')).hidden
        : name === 'text:section'
          ? attr(raw, 'text:display') === 'none'
          : attr(raw, 'text:is-hidden') === 'true'
    if (hides && depth++ === 0) out += xml.slice(from, match.index)
    open.push(hides)
  }
  return depth ? out : out + xml.slice(from)
}

export function readOdtParagraphs(contentXml: string, stylesXml = ''): Paragraph[] {
  const styleOf = readOdtStyles(stylesXml, contentXml)
  const shown = dropHidden(elements(contentXml, 'office:text')[0]?.inner ?? contentXml, styleOf)
  const body = liftOut(shown, {
    after: ['draw:text-box', 'text:note-body'],
    drop: ['office:annotation', 'text:tracked-changes', 'svg:title', 'svg:desc'],
    paragraph: ['text:p', 'text:h'],
  })
  const out: Paragraph[] = []
  const turnPage = () => {
    // none before the first words, and never two in a row
    if (out.length && out.at(-1)!.style !== 'break') out.push({ text: '', style: 'break' })
  }

  // headings and paragraphs are separate elements, so the body is walked in
  // document order rather than element by element, or the headings would all
  // end up bunched at the top
  const ORDER = /<(\/?text:list-item|text:h|text:p)(\s[^>]*?)?(\/?)>/g
  let match: RegExpExecArray | null
  let bullet = false

  while ((match = ORDER.exec(body))) {
    const [whole, name, rawAttrs = '', selfClosing] = match
    const look = styleOf(/\stext:style-name="([^"]*)"/.exec(rawAttrs)?.[1])
    if (selfClosing === '/') {
      // an empty paragraph is often there only to turn the page
      if (look.before || look.after) turnPage()
      continue
    }
    if (name.endsWith('list-item')) {
      bullet = !name.startsWith('/')
      continue
    }

    const from = match.index + whole.length
    const to = body.indexOf(`</${name}>`, from)
    if (to === -1) break
    ORDER.lastIndex = to

    const inner = body.slice(from, to)
    if (look.hidden || /<text:hidden-paragraph\s[^>]*text:is-hidden="true"/.test(inner)) continue
    if (look.before) turnPage()
    const text = plainText(inner).trim()
    if (!text) {
      if (look.after) turnPage()
      continue
    }

    if (name === 'text:h') {
      const level = /text:outline-level="(\d+)"/.exec(rawAttrs)?.[1]
      out.push({ text, style: headingStyle(level) })
    } else {
      out.push({ text: bullet ? `• ${text}` : text, style: 'body' })
    }
    // an item has one bullet, however many paragraphs it holds
    bullet = false
    if (look.after) turnPage()
  }

  if (out.at(-1)?.style === 'break') out.pop()
  return out
}

/* ── spreadsheets ──────────────────────────────────────────────── */

function cellValue(cell: { attrs: Record<string, string>; inner: string }): CellValue {
  const type = cell.attrs['office:value-type']
  if (type === 'float' || type === 'percentage' || type === 'currency') {
    const n = Number(cell.attrs['office:value'])
    if (Number.isFinite(n)) return n
  }
  // pressing Enter in a cell starts a new paragraph; joined bare, the last word
  // of one would run into the first of the next
  const text = plainText(cell.inner.replace(/<\/text:p>\s*<text:p\b/g, '</text:p>\n<text:p')).trim()
  return text || null
}

/** Drops the empty cells ODF pads every row out to. */
function trimRow(row: CellValue[]): CellValue[] {
  let end = row.length
  while (end > 0 && (row[end - 1] === null || row[end - 1] === '')) end--
  return row.slice(0, end)
}

export function readOdsSheets(contentXml: string): Sheet[] {
  const sheets: Sheet[] = []
  const content = liftOut(contentXml, { after: [], drop: ['office:annotation'], paragraph: [] })

  for (const table of elements(content, 'table:table')) {
    const rows: CellValue[][] = []

    for (const row of elements(table.inner, 'table:table-row')) {
      const cells: CellValue[] = []
      for (const cell of elements(row.inner, 'table:table-cell')) {
        const value = cellValue(cell)
        const repeat = repeatCount(cell.attrs['table:number-columns-repeated'])
        for (let i = 0; i < repeat; i++) cells.push(value)
      }

      const trimmed = trimRow(cells)
      const repeat = repeatCount(row.attrs['table:number-rows-repeated'])
      // a repeated empty row is padding, not data
      if (!trimmed.length && repeat > 1) continue
      for (let i = 0; i < repeat; i++) rows.push(trimmed)
    }

    while (rows.length && !rows[rows.length - 1].length) rows.pop()
    sheets.push({ name: table.attrs['table:name'] ?? `Sheet ${sheets.length + 1}`, rows })
  }

  return sheets
}
