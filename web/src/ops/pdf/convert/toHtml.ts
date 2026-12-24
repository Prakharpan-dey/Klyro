import type { OutputFile, Progress } from '../../types'
import { baseName } from '../../names'
import { closePdf, openPdf, renderPage } from '../core/pdfjs'
import { extractPageItems, type TextPiece } from '../core/text'

export type HtmlShape = 'text' | 'pages'

export interface PdfToHtmlParams {
  shape: HtmlShape
}

export const escapeHtml = (text: string) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

export interface TextLine {
  text: string
  x: number
  y: number
  right: number
  size: number
}

/** Pieces that stand on one line, put together, with a space where there is a gap. */
export function linesOf(pieces: TextPiece[]): TextLine[] {
  const lines: TextLine[] = []
  let end = 0
  let most = 0
  for (const piece of pieces) {
    const line = lines.at(-1)
    const near = line && Math.abs(piece.y - line.y) < Math.max(piece.height, line.size) * 0.45
    // a long way back to the left is a new line, even when it is nearly as high
    if (line && near && piece.x > end - piece.height * 2) {
      const gap = piece.x - end
      const joined = /\s$/.test(line.text) || /^\s/.test(piece.str) || gap < piece.height * 0.18
      line.text += (joined ? '' : ' ') + piece.str
      line.right = Math.max(line.right, piece.x + piece.width)
      // a large bullet does not make the words after it large
      if (piece.str.trim().length >= most)
        [most, line.size] = [piece.str.trim().length, piece.height]
    } else {
      most = piece.str.trim().length
      lines.push({
        text: piece.str,
        x: piece.x,
        y: piece.y,
        right: piece.x + piece.width,
        size: piece.height,
      })
    }
    end = piece.x + piece.width
  }
  return lines
    .map((line) => ({ ...line, text: line.text.replace(/\s+/g, ' ').trim() }))
    .filter(({ text }) => text)
}

export interface HtmlBlock {
  tag: 'h1' | 'h2' | 'h3' | 'p' | 'li' | 'ol'
  text: string
}

/** The size most of the text has, which is what headings are told from. */
export function bodySize(lines: TextLine[]): number {
  const count = new Map<number, number>()
  for (const { size, text } of lines) {
    const key = Math.round(size * 2) / 2
    count.set(key, (count.get(key) ?? 0) + text.length)
  }
  return [...count].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 10
}

const NUMBERED = /^(\d{1,3})[.)]\s+/
const BULLET = /^(?:[•◦▪●○■–—‣∙·]|\uf0b7)\s*/

/** Lines put together to paragraphs, by their distance, their size and how they end. */
export function blocksOf(lines: TextLine[], body: number): HtmlBlock[] {
  const out: HtmlBlock[] = []
  // each column ends where the longest of its own lines does
  const ends = new Map<number, number>()
  const column = (line: TextLine) => Math.round(line.x / (body * 5))
  for (const line of lines)
    ends.set(column(line), Math.max(ends.get(column(line)) ?? 0, line.right))
  const endOf = (line: TextLine) =>
    Math.max(...[-1, 0, 1].map((side) => ends.get(column(line) + side) ?? 0))
  let last: TextLine | undefined
  for (const line of lines) {
    const large = line.size / body
    const tag: HtmlBlock['tag'] =
      large > 1.7
        ? 'h1'
        : large > 1.3
          ? 'h2'
          : large > 1.12
            ? 'h3'
            : BULLET.test(line.text)
              ? 'li'
              : 'p'
    const text = tag === 'li' ? line.text.replace(BULLET, '') : line.text
    const before = out.at(-1)
    const gap = last ? last.y - line.y : Infinity
    const same = last && Math.abs(last.size - line.size) < body * 0.12
    const goesOn =
      before &&
      last &&
      same &&
      gap > 0 &&
      gap < line.size * 1.75 &&
      !NUMBERED.test(text) &&
      (tag === before.tag || (before.tag === 'li' && tag === 'p')) &&
      // a line that stopped well short was the end of a paragraph
      (tag[0] === 'h' || last.right > endOf(last) - (endOf(last) - last.x) * 0.25)
    if (goesOn && tag !== 'li') {
      // a word that was parted at the end of the line is one again
      const parted = /\p{Ll}-$/u.test(before.text) && /^\p{Ll}/u.test(text)
      before.text = parted ? before.text.slice(0, -1) + text : `${before.text} ${text}`
    } else out.push({ tag, text })
    last = line
  }
  // "1." is a list when "2." comes after it, and a year or a price otherwise
  const count = out.map(({ tag, text }) =>
    tag === 'p' ? Number(NUMBERED.exec(text)?.[1] ?? NaN) : NaN,
  )
  out.forEach((block, i) => {
    if (count[i + 1] === count[i] + 1 || count[i - 1] === count[i] - 1) block.tag = 'ol'
  })
  return out
}

export function blocksHtml(blocks: HtmlBlock[]): string {
  let out = ''
  let list = ''
  for (const { tag, text } of blocks) {
    const wanted = tag === 'li' ? 'ul' : tag === 'ol' ? 'ol' : ''
    if (wanted !== list) {
      if (list) out += `</${list}>\n`
      const from = NUMBERED.exec(text)?.[1]
      if (wanted)
        out += wanted === 'ol' && from !== '1' ? `<ol start="${from}">\n` : `<${wanted}>\n`
      list = wanted
    }
    const name = tag === 'ol' ? 'li' : tag
    out += `<${name}>${escapeHtml(tag === 'ol' ? text.replace(NUMBERED, '') : text)}</${name}>\n`
  }
  return out + (list ? `</${list}>\n` : '')
}

const page = (title: string, style: string, body: string) => `<!doctype html>
<html lang="">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)}</title>
<style>
${style}
</style>
</head>
<body>
${body}</body>
</html>
`

const TEXT_STYLE = `body { max-width: 42rem; margin: 2rem auto; padding: 0 1rem; font: 1rem/1.6 system-ui, sans-serif; color: #1a1c20; background: #fff; overflow-wrap: break-word }
h1, h2, h3 { line-height: 1.25 }`
const PAGE_STYLE = `body { margin: 0; padding: 1rem 0; background: #e6e7ea }
.page { position: relative; margin: 0 auto 1rem; background: #fff; box-shadow: 0 1px 6px #0003; max-width: 100%; container-type: inline-size; overflow: hidden }
.page img { display: block; width: 100%; height: auto }
.page span { position: absolute; white-space: pre; color: transparent; line-height: 1; transform-origin: 0 100%; font-family: sans-serif }
.page ::selection { background: #3b82f655 }`

export async function pdfToHtml(
  file: File,
  { shape }: PdfToHtmlParams,
  onProgress?: Progress,
  signal?: AbortSignal,
): Promise<OutputFile> {
  const doc = await openPdf(file)
  try {
    const title = baseName(file.name)
    const total = doc.numPages
    let empty = 0
    let html: string
    if (shape === 'text') {
      const pages: TextLine[][] = []
      for (let i = 0; i < total; i++) {
        signal?.throwIfAborted()
        onProgress?.(i, total, `Page ${i + 1} of ${total}`)
        pages.push(linesOf(await extractPageItems(doc, i)))
      }
      empty = pages.filter((lines) => !lines.length).length
      if (empty === total) {
        throw new Error(
          'There is no text in this PDF, only pictures of it. Make it searchable with OCR first, or choose pages that look like the original.',
        )
      }
      const body = bodySize(pages.flat())
      html = page(
        title,
        TEXT_STYLE,
        blocksHtml(pages.flatMap((lines) => (lines.length ? blocksOf(lines, body) : []))),
      )
    } else {
      const parts: string[] = []
      for (let i = 0; i < total; i++) {
        signal?.throwIfAborted()
        onProgress?.(i, total, `Page ${i + 1} of ${total}`)
        const own = await doc.getPage(i + 1)
        const view = own.getViewport({ scale: 1 })
        const canvas = await renderPage(doc, i, 2)
        // at once, where a blob would be made only when the page has nothing else to do
        const picture = canvas.toDataURL('image/jpeg', 0.88)
        canvas.width = 0
        canvas.height = 0
        const pieces = await extractPageItems(doc, i)
        if (!pieces.length) empty++
        const spans = pieces.map(({ str, x, y, width, height, angle = 0 }) => {
          const [left, bottom] = view.convertToViewportPoint(x, y)
          // the page itself can be turned too, so the way it runs is read off the finished page
          const [endX, endY] = view.convertToViewportPoint(x + Math.cos(angle), y + Math.sin(angle))
          const turn = Math.round((Math.atan2(endY - bottom, endX - left) * 180) / Math.PI)
          const place = `left:${((left / view.width) * 100).toFixed(2)}%;top:${(((bottom - height) / view.height) * 100).toFixed(2)}%;font-size:${((height / view.width) * 100).toFixed(3)}cqw`
          // as wide as the letters under it, so that marking them looks right
          const wide = `width:${((width / view.width) * 100).toFixed(2)}%`
          return `<span style="${place};${wide}${turn ? `;transform:rotate(${turn}deg)` : ''}">${escapeHtml(str)}</span>`
        })
        parts.push(
          `<div class="page" style="width:${Math.round(view.width * 1.333)}px"><img alt="Page ${i + 1}" width="${Math.round(view.width * 2)}" height="${Math.round(view.height * 2)}" src="${picture}">${spans.join('')}</div>\n`,
        )
      }
      html = page(title, PAGE_STYLE, parts.join(''))
    }
    onProgress?.(total, total, 'Done')
    return {
      file: new File([html], `${title}.html`, { type: 'text/html' }),
      sourceName: file.name,
      sourceSize: file.size,
      note: `${total} page${total === 1 ? '' : 's'}`,
      warning:
        empty && shape === 'text'
          ? `${empty} page${empty === 1 ? ' has' : 's have'} no text, only pictures, and ${empty === 1 ? 'is' : 'are'} not in it.`
          : undefined,
    }
  } finally {
    await closePdf(doc)
  }
}
