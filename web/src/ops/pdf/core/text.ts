import type { PDFDocumentProxy } from 'pdfjs-dist'
import type { OutputFile, Progress } from '@/ops/types'
import { baseName } from '@/ops/names'
import { closePdf, openPdf } from './pdfjs'
import { hasHindi } from './shape/letters'

interface TextItemish {
  str?: string
  transform?: number[]
  hasEOL?: boolean
}

/**
 * Text of one page, with line breaks rebuilt from the vertical position of each
 * run. pdf.js returns positioned fragments, not lines.
 */
export async function extractPageText(doc: PDFDocumentProxy, index: number): Promise<string> {
  const page = await doc.getPage(index + 1)
  const content = await page.getTextContent()
  let text = ''
  /** where the last piece ended */
  let end: [number, number] | null = null

  for (const item of content.items as (TextItemish & { width?: number })[]) {
    if (typeof item.str !== 'string') continue
    const [a = 1, b = 0, c = 0, d = 0, x = 0, y = 0] = item.transform ?? []
    // the vertical scale, which for ordinary text is the font size
    const size = Math.hypot(c, d) || 12
    // text can run up or down a page that is turned: along its line, and across it
    const reach = Math.hypot(a, b) || 1
    const [cos, sin] = [a / reach, b / reach]
    const [dx, dy] = end ? [x - end[0], y - end[1]] : [0, 0]
    const gap = dx * cos + dy * sin
    const jump = item.transform ? Math.abs(dy * cos - dx * sin) : 0

    if (jump > size * 2) {
      // a gap of more than two lines reads as a new paragraph
      if (!text.endsWith('\n\n')) text += text.endsWith('\n') ? '\n' : '\n\n'
    } else if (jump > 2) {
      if (!text.endsWith('\n')) text += '\n'
    } else if (
      text &&
      !/\s$/.test(text) &&
      /^\S/.test(item.str) &&
      // a change of font in the middle of a word leaves no gap
      (gap > size * 0.07 || gap < -size)
    ) {
      text += ' '
    }

    text += item.str
    if (item.hasEOL && !text.endsWith('\n')) text += '\n'
    const width = item.width ?? 0
    end = [x + width * cos, y + width * sin]
  }

  page.cleanup()
  return text.replace(/[ \t]+\n/g, '\n').trim()
}

export interface TextPiece {
  str: string
  /** left edge and baseline, in PDF points from the bottom-left corner */
  x: number
  y: number
  width: number
  /** cap height of the run, for callers that need to draw over it */
  height: number
  /** which way it runs on the page, in radians against the clock; left out when it lies level */
  angle?: number
}

/** Positioned text runs of one page, for callers that need the layout back. */
export async function extractPageItems(doc: PDFDocumentProxy, index: number): Promise<TextPiece[]> {
  const page = await doc.getPage(index + 1)
  const content = await page.getTextContent()
  const pieces: TextPiece[] = []
  // whether the next piece can carry on from the last
  let joins = false
  let spaced = false

  for (const item of content.items as (TextItemish & { width?: number; height?: number })[]) {
    if (typeof item.str !== 'string') continue
    if (!item.str.trim()) {
      // a gap no wider than a space keeps the words around it together
      if (item.str && (item.width ?? 0) > (item.height || pieces.at(-1)?.height || 10) * 0.32)
        joins = false
      else spaced ||= Boolean(item.str)
      continue
    }
    const last = pieces.at(-1)
    const level = Math.abs(item.transform?.[1] ?? 0) <= 0.01
    const height = item.height || Math.abs(item.transform?.[3] ?? 0) || 10
    const x = item.transform?.[4] ?? 0
    // Hindi beside Latin is often two fonts in one phrase. Anything else is left
    // apart, as two cells of a table can stand as close as two words
    if (
      joins &&
      last &&
      (hasHindi(last.str) || hasHindi(item.str)) &&
      level &&
      last.angle === undefined &&
      Math.abs(last.height - height) < height * 0.2 &&
      Math.abs(last.y - (item.transform?.[5] ?? 0)) < 0.5 &&
      Math.abs(x - last.x - last.width) < height * (spaced ? 0.32 : 0.07)
    ) {
      last.str += (spaced && !last.str.endsWith(' ') ? ' ' : '') + item.str
      spaced = false
      last.width = x + (item.width ?? 0) - last.x
      continue
    }
    joins = true
    spaced = false
    pieces.push({
      str: item.str,
      x: item.transform?.[4] ?? 0,
      y: item.transform?.[5] ?? 0,
      width: item.width ?? 0,
      height: item.height || Math.abs(item.transform?.[3] ?? 0) || 10,
      ...(Math.abs(item.transform?.[1] ?? 0) > 0.01 && {
        angle: Math.atan2(item.transform![1], item.transform![0]),
      }),
    })
  }

  page.cleanup()
  return pieces
}

export async function extractText(file: File, onProgress?: Progress): Promise<string[]> {
  const doc = await openPdf(file)
  try {
    const pages: string[] = []
    for (let i = 0; i < doc.numPages; i++) {
      onProgress?.(i, doc.numPages, `Reading page ${i + 1}`)
      pages.push(await extractPageText(doc, i))
    }
    return pages
  } finally {
    await closePdf(doc)
  }
}

export interface TextExportParams {
  /** 'joined' writes one file, 'per-page' writes one file per page */
  shape: 'joined' | 'per-page'
  /** add "--- page n ---" separators in the joined file */
  pageMarkers: boolean
}

export async function pdfToText(
  file: File,
  params: TextExportParams,
  onProgress?: Progress,
): Promise<OutputFile[]> {
  const pages = await extractText(file, onProgress)
  const base = baseName(file.name)

  if (params.shape === 'per-page') {
    const digits = String(pages.length).length
    return pages.map((text, i) => ({
      file: new File([text], `${base}-${String(i + 1).padStart(digits, '0')}.txt`, {
        type: 'text/plain',
      }),
      sourceName: file.name,
      sourceSize: Math.round(file.size / pages.length),
      note: `${text.length} chars`,
    }))
  }

  const joined = pages
    .map((text, i) => (params.pageMarkers ? `--- page ${i + 1} ---\n${text}` : text))
    .join('\n\n')

  return [
    {
      file: new File([joined], `${base}.txt`, { type: 'text/plain' }),
      sourceName: file.name,
      sourceSize: file.size,
      note: `${pages.length} pp · ${joined.length} chars`,
    },
  ]
}

export interface ChunkParams {
  /** rough characters per chunk; chunks break on paragraph boundaries */
  chunkChars: number
}

/** Splits text into chunks on blank lines, keeping each chunk near the target size. */
export function chunkText(
  pages: string[],
  chunkChars: number,
): { text: string; pages: number[] }[] {
  const chunks: { text: string; pages: number[] }[] = []
  let current = ''
  let touched: number[] = []

  const flush = () => {
    if (current.trim()) chunks.push({ text: current.trim(), pages: [...new Set(touched)] })
    current = ''
    touched = []
  }

  pages.forEach((page, index) => {
    for (const paragraph of page.split(/\n{2,}/)) {
      if (!paragraph.trim()) continue
      if (current.length + paragraph.length > chunkChars && current) flush()
      current += (current ? '\n\n' : '') + paragraph.trim()
      touched.push(index + 1)
    }
  })
  flush()

  return chunks
}

/** Markdown built for pasting into a chat or a retrieval pipeline. */
export async function pdfForAi(
  file: File,
  params: ChunkParams,
  onProgress?: Progress,
): Promise<OutputFile[]> {
  const pages = await extractText(file, onProgress)
  const chunks = chunkText(pages, params.chunkChars)
  const title = baseName(file.name)

  const markdown = [
    `# ${title}`,
    `Source: ${file.name} · ${pages.length} pages · ${chunks.length} chunks`,
    '',
    ...chunks.map(
      (chunk, i) =>
        `## Chunk ${i + 1} (page${chunk.pages.length > 1 ? 's' : ''} ${chunk.pages.join(', ')})\n\n${chunk.text}`,
    ),
  ].join('\n\n')

  return [
    {
      file: new File([markdown], `${title}.md`, { type: 'text/markdown' }),
      sourceName: file.name,
      sourceSize: file.size,
      note: `${chunks.length} chunks`,
    },
  ]
}
