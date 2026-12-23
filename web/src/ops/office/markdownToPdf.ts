import type { PDFFont, PDFPage } from 'pdf-lib'
import { sheetSize } from '../pdf/core/geometry'
import { baseName } from '../names'
import { pdfLib, savePdf } from '../pdf/core/load'
import { mmToPt, stripNonLatin, type FontFamily } from '../pdf/core/stamp'
import type { OutputFile, Progress } from '../types'
import { parseMarkdown, spansText, type Align, type Block, type Span } from './markdown'

/** Lays a Markdown tree out on pages. */

export interface MarkdownPdfParams {
  pageSize: 'a4' | 'letter'
  family: FontFamily
  /** body size in points; headings and code scale off this */
  size: number
  marginMm: number
}

const LEADING = 1.45
const CODE_SCALE = 0.88
const TABLE_SCALE = 0.92
const HEADING_SCALE = { 1: 1.9, 2: 1.5, 3: 1.25, 4: 1.1, 5: 1, 6: 0.92 } as const

/** Lookalikes for a few characters the built-in fonts lack but text is full of. */
const SWAPS: [RegExp, string][] = [
  [/[\u2010\u2011\u2212]/g, '-'],
  [/[\u2000-\u200a\u202f\u205f\u3000]/g, ' '],
  // invisible joiners and direction marks take nothing with them when they go
  [/\u00ad|[\u200b-\u200f]|\u2060|\ufe0e|\ufe0f|\ufeff/g, ''],
  // control characters, which the fonts have no shape for either
  // oxlint-disable-next-line no-control-regex
  [/[\u0000-\u0008\u000b-\u001f\u007f-\u009f]/g, ''],
]

interface Style {
  font: PDFFont
  size: number
  colour: 'ink' | 'soft' | 'link'
  strike: boolean
  code: boolean
  href?: string
}

/** A stretch of text in one style. */
interface Run {
  text: string
  width: number
  style: Style
}

interface Line {
  runs: Run[]
  width: number
}

interface TableLayout {
  size: number
  widths: number[]
  head: Line[][]
  rows: Line[][][]
}

const CELL_X = 6
const CELL_Y = 4

export async function markdownToPdf(
  source: { text: string; name: string; size: number },
  params: MarkdownPdfParams,
  onProgress?: Progress,
): Promise<OutputFile> {
  const { PDFDocument, PDFString, StandardFonts, rgb } = await pdfLib()
  const blocks = parseMarkdown(source.text)
  const doc = await PDFDocument.create()

  const faces = {
    helvetica: ['Helvetica', 'HelveticaBold', 'HelveticaOblique', 'HelveticaBoldOblique'],
    times: ['TimesRoman', 'TimesRomanBold', 'TimesRomanItalic', 'TimesRomanBoldItalic'],
    courier: ['Courier', 'CourierBold', 'CourierOblique', 'CourierBoldOblique'],
  } as const
  const load = (family: FontFamily) =>
    Promise.all(faces[family].map((name) => doc.embedFont(StandardFonts[name])))
  const text = await load(params.family)
  const mono = params.family === 'courier' ? text : await load('courier')

  const colours = {
    ink: rgb(0.1, 0.1, 0.1),
    soft: rgb(0.38, 0.38, 0.38),
    link: rgb(0.07, 0.32, 0.68),
    line: rgb(0.78, 0.78, 0.78),
    shade: rgb(0.945, 0.945, 0.945),
  }

  // ------------------------------------------------------------ measuring

  let dropped = 0
  let pictures = 0
  let drawn = 0
  const clean = (value: string) => {
    let out = value.normalize('NFC')
    for (const [from, to] of SWAPS) out = out.replace(from, to)
    // counted as the person would count them: an emoji is one, not two halves
    const kept = stripNonLatin(out)
    if (kept.length !== out.length) dropped += [...out].length - [...kept].length
    return kept
  }

  // text is drawn without kerning, so a run is exactly as wide as its letters
  const letters = new Map<PDFFont, Map<string, number>>()
  const widthOf = (value: string, font: PDFFont, size: number) => {
    let known = letters.get(font)
    if (!known) letters.set(font, (known = new Map()))
    let total = 0
    for (const char of value) {
      let width = known.get(char)
      if (width === undefined) known.set(char, (width = font.widthOfTextAtSize(char, 1000) / 1000))
      total += width
    }
    return total * size
  }

  const styleOf = (span: Span, size: number, bold: boolean, soft: boolean): Style => {
    const family = span.code ? mono : text
    const face = (bold || span.bold ? 1 : 0) + (span.italic || span.picture ? 2 : 0)
    return {
      font: family[face],
      size: span.code && params.family !== 'courier' ? size * CODE_SCALE : size,
      colour: span.href ? 'link' : soft || span.picture ? 'soft' : 'ink',
      strike: Boolean(span.strike),
      code: Boolean(span.code),
      href: span.href,
    }
  }

  /** Greedy wrap over styled text. A word wider than the line is cut to fit. */
  const wrap = (
    spans: Span[],
    max: number,
    size: number,
    { bold = false, soft = false } = {},
  ): Line[] => {
    const lines: Line[] = []
    let line: Line = { runs: [], width: 0 }
    const add = (value: string, style: Style, width: number) => {
      const last = line.runs.at(-1)
      if (last?.style === style) {
        last.text += value
        last.width += width
      } else {
        line.runs.push({ text: value, style, width })
      }
      line.width += width
    }
    const flush = () => {
      lines.push(line)
      line = { runs: [], width: 0 }
    }

    // a word can change style halfway, as in **bold**ly
    let word: Run[] = []
    let wordWidth = 0
    let gap: Style | undefined
    const place = () => {
      if (!word.length) return
      const space = gap && line.runs.length ? widthOf(' ', gap.font, gap.size) : 0
      if (line.width + space + wordWidth <= max) {
        if (space && gap) add(' ', gap, space)
        for (const run of word) add(run.text, run.style, run.width)
      } else {
        if (line.runs.length) flush()
        for (const run of word) {
          if (line.width + run.width <= max) {
            add(run.text, run.style, run.width)
            continue
          }
          for (const char of run.text) {
            const width = widthOf(char, run.style.font, run.style.size)
            if (line.runs.length && line.width + width > max) flush()
            add(char, run.style, width)
          }
        }
      }
      word = []
      wordWidth = 0
      gap = undefined
    }

    for (const span of spans) {
      if (span.breaks) {
        place()
        flush()
        gap = undefined
        continue
      }
      const style = styleOf(span, size, bold, soft)
      if (span.picture) pictures++
      for (const part of clean(span.text).split(/([ \t\n]+)/)) {
        if (!part) continue
        if (/^[ \t\n]/.test(part)) {
          place()
          gap = style
        } else {
          const width = widthOf(part, style.font, style.size)
          word.push({ text: part, style, width })
          wordWidth += width
        }
      }
    }
    place()
    if (line.runs.length) flush()
    return lines
  }

  // ------------------------------------------------------------ pages

  const [pageWidth, pageHeight] = sheetSize(params.pageSize, 'portrait')
  const margin = mmToPt(params.marginMm)
  const top = pageHeight - margin
  const usable = pageHeight - margin * 2
  const pages: PDFPage[] = []
  let page!: PDFPage
  let y = top

  const newPage = () => {
    page = doc.addPage([pageWidth, pageHeight])
    pages.push(page)
    y = top
  }
  newPage()

  /** Starts a new page unless this much fits; what is taller than a page starts one anyway. */
  const ensure = (height: number) => {
    if (y < top && y - Math.min(height, usable) < margin - 0.01) newPage()
  }
  const space = (height: number) => {
    if (y < top) y -= height
  }

  const rect = (x: number, base: number, width: number, height: number, fill: 'shade' | 'line') =>
    page.drawRectangle({ x, y: base, width, height, color: colours[fill] })
  const stroke = (x1: number, y1: number, x2: number, y2: number, thickness = 0.6) =>
    page.drawLine({
      start: { x: x1, y: y1 },
      end: { x: x2, y: y2 },
      thickness,
      color: colours.line,
    })

  const link = (href: string, x: number, base: number, width: number, height: number) => {
    const annotation = doc.context.obj({
      Type: 'Annot',
      Subtype: 'Link',
      Rect: [x, base, x + width, base + height],
      Border: [0, 0, 0],
      A: { S: 'URI', URI: PDFString.of(href.replace(/[\\()]/g, '\\$&')) },
    })
    page.node.addAnnot(doc.context.register(annotation))
  }

  /** One line of text; `lineTop` is the top of the space it takes up. */
  const drawLine = (line: Line, x: number, lineTop: number, lineHeight: number, size: number) => {
    const base = lineTop - lineHeight / 2 - size * 0.32
    let at = x
    for (const { text: value, width, style } of line.runs) {
      if (style.code) rect(at - 1, base - size * 0.25, width + 2, size * 1.15, 'shade')
      if (value.trim()) drawn++
      page.drawText(value, {
        x: at,
        y: base,
        size: style.size,
        font: style.font,
        color: colours[style.colour],
      })
      const ruled = (offset: number) =>
        page.drawLine({
          start: { x: at, y: base + offset },
          end: { x: at + width, y: base + offset },
          thickness: Math.max(0.5, size * 0.05),
          color: colours[style.colour],
        })
      if (style.strike) ruled(size * 0.27)
      if (style.href) {
        ruled(-size * 0.13)
        link(style.href, at, base - size * 0.25, width, size * 1.15)
      }
      at += width
    }
  }

  // ------------------------------------------------------------ blocks

  const { size } = params
  const lineHeight = size * LEADING
  const PARA_GAP = size * 0.65
  const CODE_PAD = size * 0.6
  const codeSize = size * CODE_SCALE
  const codeLine = codeSize * 1.4

  interface Frame {
    x: number
    width: number
    soft: boolean
  }

  /** Moves the left edge in, unless that would leave no room to write in. */
  const indent = (frame: Frame, by: number): Frame =>
    frame.width - by < size * 6 ? frame : { ...frame, x: frame.x + by, width: frame.width - by }

  const quoted = (frame: Frame): Frame => ({ ...indent(frame, size), soft: true })

  // wrapping is worked out once per block, though page breaks look ahead at it
  const wrapped = new Map<Block, Line[]>()
  const linesOf = (block: Block & { spans: Span[] }, frame: Frame) => {
    let lines = wrapped.get(block)
    if (!lines) {
      const heading = block.kind === 'heading'
      lines = wrap(block.spans, frame.width, heading ? headingSize(block.level) : size, {
        bold: heading,
        soft: frame.soft,
      })
      wrapped.set(block, lines)
    }
    return lines
  }
  const headingSize = (level: keyof typeof HEADING_SCALE) => size * HEADING_SCALE[level]
  const headingLine = (level: keyof typeof HEADING_SCALE) => headingSize(level) * 1.25
  const headingGap = (level: keyof typeof HEADING_SCALE) => headingSize(level) * 0.55

  const codeLines = new Map<Block, string[]>()
  const codeOf = (block: Block & { kind: 'code' }, frame: Frame) => {
    let lines = codeLines.get(block)
    if (!lines) {
      const letter = widthOf('x', mono[0], codeSize)
      const across = Math.max(1, Math.floor((frame.width - CODE_PAD * 2) / letter))
      lines = block.text.split('\n').flatMap((raw) => {
        const line = clean(raw.replace(/\t/g, '    ')).trimEnd()
        const parts: string[] = []
        for (let i = 0; i < line.length; i += across) parts.push(line.slice(i, i + across))
        return parts.length ? parts : ['']
      })
      codeLines.set(block, lines)
    }
    return lines
  }

  const tables = new Map<Block, TableLayout | null>()
  const tableOf = (block: Block & { kind: 'table' }, frame: Frame): TableLayout | null => {
    const known = tables.get(block)
    if (known !== undefined) return known

    const cellSize = size * TABLE_SCALE
    const columns = block.head.length
    const room = frame.width - columns * CELL_X * 2
    // with less than a couple of letters each, columns say nothing
    if (room < columns * cellSize * 1.5) {
      tables.set(block, null)
      return null
    }

    const wide = new Array<number>(columns).fill(0)
    const least = new Array<number>(columns).fill(0)
    const before = [dropped, pictures] as const
    const measure = (cells: Span[][], bold: boolean) =>
      cells.forEach((cell, c) => {
        const [line] = wrap(cell, Infinity, cellSize, { bold })
        if (!line) return
        wide[c] = Math.max(wide[c], line.width)
        for (const { text: value, style } of line.runs) {
          for (const word of value.split(' ')) {
            least[c] = Math.max(least[c], widthOf(word, style.font, style.size))
          }
        }
      })
    measure(block.head, true)
    for (const row of block.rows) measure(row, false)
    // the cells are wrapped again below, where the count is kept
    ;[dropped, pictures] = before

    const sum = (values: number[]) => values.reduce((a, b) => a + b, 0)
    // one very long word must not starve the other columns
    const floor = least.map((value) => Math.max(cellSize, Math.min(value, (room / columns) * 1.5)))
    let widths: number[]
    if (sum(wide) <= room) {
      widths = wide.map((value) => Math.max(value, cellSize) + 0.01)
      const over = sum(widths) - room
      if (over > 0) widths = widths.map((value) => (value * room) / (room + over))
    } else if (sum(floor) >= room) {
      widths = floor.map((value) => (value * room) / sum(floor))
    } else {
      const wish = wide.map((value, c) => Math.max(0, value - floor[c]))
      const spare = room - sum(floor)
      widths = floor.map((value, c) => value + (spare * wish[c]) / (sum(wish) || 1))
    }

    const cells = (row: Span[][], bold: boolean) =>
      row.map((cell, c) => wrap(cell, widths[c], cellSize, { bold }))
    const layout: TableLayout = {
      size: cellSize,
      widths: widths.map((value) => value + CELL_X * 2),
      head: cells(block.head, true),
      rows: block.rows.map((row) => cells(row, false)),
    }
    tables.set(block, layout)
    return layout
  }
  const rowLines = (row: Line[][]) => Math.max(1, ...row.map((cell) => cell.length))

  const markerWidth = (block: Block & { kind: 'list' }) =>
    block.ordered
      ? Math.max(
          size * 1.6,
          widthOf(`${block.start + block.items.length - 1}.`, text[0], size) + size * 0.6,
        )
      : size * 1.6

  /** The least that must fit for a block to begin on this page. */
  const startOf = (blocks: Block[], from: number, frame: Frame): number => {
    let height = 0
    for (let i = from; i < blocks.length && height < usable; i++) {
      const block = blocks[i]
      if (block.kind === 'heading') {
        // a heading stays with what it introduces
        height += headingLine(block.level) * linesOf(block, frame).length + headingGap(block.level)
        if (i > from) height += headingGap(block.level) * 2
        continue
      }
      if (block.kind === 'code') return height + CODE_PAD * 2 + codeLine
      if (block.kind === 'rule') return height + PARA_GAP * 2
      if (block.kind === 'quote') return height + startOf(block.children, 0, quoted(frame))
      if (block.kind === 'list') {
        const inner = indent(frame, markerWidth(block))
        return height + Math.max(lineHeight, startOf(block.items[0]?.children ?? [], 0, inner))
      }
      if (block.kind === 'table') {
        const table = tableOf(block, frame)
        const line = size * TABLE_SCALE * 1.35
        const rows = table ? rowLines(table.head) + (table.rows[0] ? 1 : 0) : 1
        return height + rows * line + CELL_Y * 4
      }
      // only read when asked for, and never for a PDF
      if (block.kind === 'html') return height
      // two lines, so a paragraph does not leave just one behind
      return height + lineHeight * Math.min(2, linesOf(block, frame).length)
    }
    return height
  }

  const drawLines = (lines: Line[], frame: Frame, height: number, type: number) => {
    lines.forEach((line, i) => {
      // nor does it carry just one over to the next page
      const left = lines.length - i
      ensure(left === 2 && lines.length > 3 ? height * 2 : height)
      drawLine(line, frame.x, y, height, type)
      y -= height
    })
  }

  const drawCode = (block: Block & { kind: 'code' }, frame: Frame) => {
    const lines = codeOf(block, frame)
    let i = 0
    while (i < lines.length) {
      ensure(CODE_PAD * 2 + codeLine)
      const fits = Math.max(1, Math.floor((y - margin - CODE_PAD * 2) / codeLine + 0.001))
      const part = lines.slice(i, i + fits)
      const height = part.length * codeLine + CODE_PAD * 2
      rect(frame.x, y - height, frame.width, height, 'shade')
      part.forEach((value, k) => {
        if (!value.trim()) return
        drawn++
        page.drawText(value, {
          x: frame.x + CODE_PAD,
          y: y - CODE_PAD - codeLine * k - codeLine / 2 - codeSize * 0.32,
          size: codeSize,
          font: mono[0],
          color: colours.ink,
        })
      })
      y -= height
      i += part.length
    }
  }

  const drawTable = (block: Block & { kind: 'table' }, frame: Frame) => {
    const table = tableOf(block, frame)
    if (!table) {
      // too many columns for the page: each row as a line of its own
      for (const [r, row] of [block.head, ...block.rows].entries()) {
        const spans = row.flatMap((cell, c): Span[] => (c ? [{ text: ' | ' }, ...cell] : cell))
        const lines = wrap(spans, frame.width, size, { bold: r === 0, soft: frame.soft })
        drawLines(lines, frame, lineHeight, size)
      }
      return
    }
    const line = table.size * 1.35
    const total = table.widths.reduce((a, b) => a + b, 0)
    const heightOf = (count: number) => count * line + CELL_Y * 2

    const drawRow = (row: Line[][], from: number, count: number, head: boolean) => {
      const height = heightOf(count)
      if (head) rect(frame.x, y - height, total, height, 'shade')
      let x = frame.x
      table.widths.forEach((width, c) => {
        const align: Align = block.align[c]
        const spare = (used: number) => width - CELL_X * 2 - used
        ;(row[c] ?? []).slice(from, from + count).forEach((each, k) => {
          const shift =
            align === 'right' ? spare(each.width) : align === 'center' ? spare(each.width) / 2 : 0
          drawLine(each, x + CELL_X + shift, y - CELL_Y - k * line, line, table.size)
        })
        stroke(x, y, x, y - height)
        x += width
      })
      stroke(x, y, x, y - height)
      stroke(frame.x, y, x, y)
      stroke(frame.x, y - height, x, y - height)
      y -= height
    }

    const headCount = rowLines(table.head)
    // a header that fills half the page is not worth repeating
    const repeats = heightOf(headCount) < usable * 0.4
    const fresh = () => {
      newPage()
      if (repeats) drawRow(table.head, 0, headCount, true)
    }
    const drawWhole = (row: Line[][], head: boolean) => {
      const count = rowLines(row)
      const full = usable - (repeats && !head ? heightOf(headCount) : 0)
      if (y - heightOf(count) < margin && y < top && heightOf(count) <= full) {
        if (head) newPage()
        else fresh()
      }
      // a row taller than a page is carried over line by line
      let done = 0
      while (done < count) {
        let fits = Math.floor((y - margin - CELL_Y * 2) / line + 0.001)
        if (fits < 1) {
          if (head) newPage()
          else fresh()
          fits = Math.max(1, Math.floor((y - margin - CELL_Y * 2) / line + 0.001))
        }
        const part = Math.min(fits, count - done)
        drawRow(row, done, part, head)
        done += part
      }
    }
    drawWhole(table.head, true)
    for (const row of table.rows) drawWhole(row, false)
  }

  const drawBox = (x: number, checked: boolean) => {
    const side = size * 0.72
    const base = y - lineHeight / 2 - side / 2
    page.drawRectangle({
      x,
      y: base,
      width: side,
      height: side,
      borderColor: colours.soft,
      borderWidth: 0.8,
    })
    if (!checked) return
    const at = (dx: number, dy: number) => ({ x: x + side * dx, y: base + side * dy })
    const tick = { thickness: 1.2, color: colours.ink }
    page.drawLine({ start: at(0.2, 0.5), end: at(0.42, 0.24), ...tick })
    page.drawLine({ start: at(0.42, 0.24), end: at(0.82, 0.78), ...tick })
  }

  const drawList = (block: Block & { kind: 'list' }, frame: Frame) => {
    const width = markerWidth(block)
    const inner = indent(frame, width)
    block.items.forEach((item, i) => {
      if (i) space(block.tight ? size * 0.2 : PARA_GAP)
      ensure(Math.max(lineHeight, startOf(item.children, 0, inner)))
      const label = block.ordered ? `${block.start + i}.` : '•'
      const edge = inner.x - size * 0.5
      // with no room left to indent, the marker would land on the text
      if (inner !== frame) {
        if (item.checked !== undefined) drawBox(edge - size * 0.72, item.checked)
        else {
          page.drawText(label, {
            x: edge - widthOf(label, text[0], size),
            y: y - lineHeight / 2 - size * 0.32,
            size,
            font: text[0],
            color: colours[frame.soft ? 'soft' : 'ink'],
          })
        }
      }
      if (item.children.length) drawBlocks(item.children, inner, block.tight)
      else y -= lineHeight
    })
  }

  const drawQuote = (block: Block & { kind: 'quote' }, frame: Frame) => {
    ensure(startOf([block], 0, frame))
    const first = pages.length - 1
    const from = y
    drawBlocks(block.children, quoted(frame), false)
    // the bar is drawn last, once it is known where the quote ended
    for (let p = first; p < pages.length; p++) {
      const high = p === first ? from : top
      const low = p === pages.length - 1 ? Math.max(y, margin) : margin
      if (high <= low) continue
      pages[p].drawRectangle({
        x: frame.x,
        y: low,
        width: 2.2,
        height: high - low,
        color: colours.line,
      })
    }
  }

  function drawBlock(blocks: Block[], i: number, frame: Frame) {
    const block = blocks[i]
    if (block.kind === 'heading') {
      if (i) space(headingGap(block.level))
      ensure(startOf(blocks, i, frame))
      drawLines(linesOf(block, frame), frame, headingLine(block.level), headingSize(block.level))
    } else if (block.kind === 'paragraph') {
      ensure(startOf(blocks, i, frame))
      drawLines(linesOf(block, frame), frame, lineHeight, size)
    } else if (block.kind === 'code') {
      drawCode(block, frame)
    } else if (block.kind === 'rule') {
      ensure(PARA_GAP * 2)
      y -= PARA_GAP
      stroke(frame.x, y, frame.x + frame.width, y, 0.8)
      y -= PARA_GAP * 0.4
    } else if (block.kind === 'table') {
      ensure(startOf(blocks, i, frame))
      drawTable(block, frame)
    } else if (block.kind === 'list') {
      drawList(block, frame)
    } else if (block.kind === 'quote') {
      drawQuote(block, frame)
    }
  }

  function drawBlocks(blocks: Block[], frame: Frame, tight: boolean) {
    blocks.forEach((_, i) => {
      if (i) space(tight ? size * 0.2 : PARA_GAP)
      drawBlock(blocks, i, frame)
    })
  }

  const body: Frame = { x: margin, width: pageWidth - margin * 2, soft: false }
  for (let i = 0; i < blocks.length; i++) {
    if (i % 50 === 0) {
      onProgress?.(i, blocks.length, 'Laying out pages')
      if (i) await new Promise((r) => setTimeout(r, 0))
    }
    if (i) space(PARA_GAP)
    drawBlock(blocks, i, body)
  }

  // ------------------------------------------------------------ result

  if (dropped && !drawn) {
    throw new Error(
      'None of this text can be drawn: the built-in PDF fonts only cover Latin letters.',
    )
  }
  const title = blocks.find((b) => b.kind === 'heading')
  if (title) doc.setTitle(clean(spansText(title.spans)))
  onProgress?.(blocks.length, blocks.length, 'Writing the PDF')

  const warnings = [
    dropped &&
      `${dropped} character${dropped === 1 ? ' was' : 's were'} left out: the built-in PDF fonts only cover Latin text.`,
    pictures && 'Pictures are not fetched, so their descriptions are printed instead.',
  ].filter(Boolean)
  return {
    file: await savePdf(doc, `${baseName(source.name)}.pdf`),
    sourceName: source.name,
    sourceSize: source.size,
    note: `${pages.length} pp`,
    warning: warnings.length ? warnings.join(' ') : undefined,
  }
}
