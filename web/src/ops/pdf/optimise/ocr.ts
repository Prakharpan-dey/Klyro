import type { PDFDocument } from 'pdf-lib'
import { eachFile } from '@/ops/batch'
import type { OutputFile, Progress } from '@/ops/types'
import { embeddableBytes } from '../convert/fromImages'
import { baseName } from '@/ops/names'
import { loadPdf, pdfLib, savePdf } from '../core/load'
import { closePdf, openPdf, renderPage } from '../core/pdfjs'

/**
 * Optical character recognition, in the tab.
 *
 * A scan is a picture of words, so nothing can search or copy it. Tesseract
 * reads the picture and returns the words with their positions; those go back
 * onto the original page as an invisible layer, leaving the page exactly as it
 * looked while making it searchable.
 *
 * The engine and the language models are served from this origin (see
 * scripts/ocr-assets.mjs). The first run downloads a few megabytes of model,
 * the browser keeps it, and no part of your file is ever sent anywhere.
 */

export type OcrLanguage = 'eng' | 'hin' | 'eng+hin'

export interface OcrParams {
  language: OcrLanguage
  /** resolution the page is rendered at before reading; higher is slower */
  dpi: number
  /** put the words back on the page, or just hand back a text file */
  output: 'searchable' | 'text'
}

export class OcrError extends Error {}

interface PageResult {
  text: string
  /** a one-page PDF holding only the invisible text layer */
  layer: Uint8Array | null
  confidence: number
}

type Recognizer = {
  read: (image: HTMLCanvasElement | Blob, wantLayer: boolean) => Promise<PageResult>
  close: () => Promise<void>
}

const base = import.meta.env.BASE_URL

async function startEngine(
  params: OcrParams,
  onStage: (label: string) => void,
): Promise<Recognizer> {
  const { createWorker } = await import('tesseract.js')

  // createWorker only settles when the engine's own code loads; a language file
  // that fails to arrive or cannot be read is reported to errorHandler alone,
  // and waiting on the promise by itself would wait forever
  let fail: (reason: unknown) => void
  const failed = new Promise<never>((_, reject) => {
    fail = reject
  })

  const starting = createWorker(params.language, 1, {
    workerPath: `${base}ocr/worker.min.js`,
    corePath: `${base}ocr/`,
    langPath: `${base}ocr/lang`,
    gzip: true,
    logger: (message: { status?: string; progress?: number }) => {
      if (message.status === 'loading tesseract core') onStage('Starting the reader')
      else if (message.status?.startsWith('load')) onStage('Loading the language')
    },
    errorHandler: (reason: unknown) => fail(reason),
  })

  const worker = await Promise.race([starting, failed]).catch(() => {
    throw new OcrError(
      'The reader could not start because one of its files did not load. Check your connection and try again',
    )
  })

  return {
    async read(image, wantLayer) {
      const { data } = await worker.recognize(
        image,
        { pdfTextOnly: true },
        { text: true, pdf: wantLayer },
      )
      const pdf = (data as { pdf?: number[] | Uint8Array | null }).pdf
      return {
        text: data.text ?? '',
        layer: pdf ? Uint8Array.from(pdf) : null,
        confidence: data.confidence ?? 0,
      }
    },
    close: async () => {
      await worker.terminate()
    },
  }
}

/** Draws a one-page text layer over a page, stretched to fit it exactly. */
async function layerOnto(target: PDFDocument, pageIndex: number, layer: Uint8Array) {
  const { PDFDocument } = await pdfLib()
  const source = await PDFDocument.load(layer)
  const [first] = source.getPages()
  if (!first) return
  const embedded = await target.embedPage(first)
  const page = target.getPage(pageIndex)
  const { width, height } = page.getSize()
  page.drawPage(embedded, { x: 0, y: 0, width, height })
}

function textFile(file: File, pages: string[]): OutputFile {
  const text = pages.join('\n\n')
  return {
    file: new File([text], `${baseName(file.name)}.txt`, { type: 'text/plain' }),
    sourceName: file.name,
    sourceSize: file.size,
    note: `${text.trim().split(/\s+/).filter(Boolean).length} words`,
  }
}

async function ocrPdf(
  file: File,
  engine: Recognizer,
  params: OcrParams,
  report: (page: number, pages: number) => void,
): Promise<OutputFile> {
  const doc = await openPdf(file)
  const pages: string[] = []
  const layers: (Uint8Array | null)[] = []
  const unsure: number[] = []
  const hadText: number[] = []
  let confidence = 0

  try {
    for (let i = 0; i < doc.numPages; i++) {
      report(i, doc.numPages)
      const existing = await (await doc.getPage(i + 1)).getTextContent()
      if (existing.items.some((item) => 'str' in item && item.str.trim())) hadText.push(i + 1)
      const canvas = await renderPage(doc, i, params.dpi / 72)
      const result = await engine.read(canvas, params.output === 'searchable')
      canvas.width = 0
      canvas.height = 0
      pages.push(result.text.trim())
      layers.push(result.layer)
      if (result.text.trim() && result.confidence < SURE_ENOUGH) unsure.push(i + 1)
      confidence += result.confidence
    }
  } finally {
    await closePdf(doc)
  }

  if (params.output === 'text') return textFile(file, pages)

  const target = await loadPdf(file)
  for (const [i, layer] of layers.entries()) if (layer) await layerOnto(target, i, layer)

  const words = pages.join(' ').split(/\s+/).filter(Boolean).length
  return {
    file: await savePdf(target, `${baseName(file.name)}-searchable.pdf`),
    sourceName: file.name,
    sourceSize: file.size,
    note: `${words} words · ${Math.round(confidence / Math.max(1, layers.length))}% sure`,
    warning: !words
      ? 'No text was found on these pages.'
      : [
          hadText.length &&
            `${pageList(hadText)} already had text, so a second, invisible copy was added; a search may find words twice.`,
          unsure.length &&
            `${pageList(unsure)} read poorly. If a page is sideways, turn it upright with Rotate PDF first and run this again.`,
        ]
          .filter(Boolean)
          .join(' ') || undefined,
  }
}

function pageList(pages: number[]): string {
  if (pages.length === 1) return `Page ${pages[0]}`
  return pages.length > 6 ? `${pages.length} pages` : `Pages ${pages.join(', ')}`
}

/** Below this, a read is likely garbage: often a page lying on its side. */
const SURE_ENOUGH = 60

/** The picture turned a quarter, half or three quarters clockwise, as a JPEG. */
async function turned(source: Blob, quarters: 1 | 2 | 3): Promise<ArrayBuffer> {
  const bitmap = await createImageBitmap(source)
  const sideways = quarters % 2 === 1
  const canvas = document.createElement('canvas')
  canvas.width = sideways ? bitmap.height : bitmap.width
  canvas.height = sideways ? bitmap.width : bitmap.height
  const ctx = canvas.getContext('2d')!
  ctx.translate(canvas.width / 2, canvas.height / 2)
  ctx.rotate((quarters * Math.PI) / 2)
  ctx.drawImage(bitmap, -bitmap.width / 2, -bitmap.height / 2)
  bitmap.close()
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/jpeg', 0.92))
  canvas.width = 0
  canvas.height = 0
  if (!blob) throw new OcrError('This image could not be turned upright')
  return blob.arrayBuffer()
}

async function ocrImage(file: File, engine: Recognizer, params: OcrParams): Promise<OutputFile> {
  // The same upright pixels go to the reader and into the PDF. A phone photo
  // is stored sideways with a tag saying so, which a PDF ignores; reading the
  // raw file would also place the words for a picture the page doesn't show.
  const opened = await embeddableBytes(file).catch(() => {
    throw new OcrError('This image could not be opened')
  })
  let bytes = opened.bytes
  let kind = opened.kind
  const upright = new Blob([bytes], { type: kind === 'png' ? 'image/png' : 'image/jpeg' })
  const wantLayer = params.output === 'searchable'

  let result = await engine.read(upright, wantLayer)
  let turn = 0
  // a scan fed in sideways carries no tag to say so and reads as noise; the
  // other three ways up are tried, and the one that reads best is kept
  if (result.confidence < SURE_ENOUGH) {
    for (const quarters of [1, 2, 3] as const) {
      const candidate = await turned(upright, quarters)
      const attempt = await engine.read(new Blob([candidate], { type: 'image/jpeg' }), wantLayer)
      if (attempt.confidence > result.confidence + 10) {
        result = attempt
        bytes = candidate
        kind = 'jpg'
        turn = quarters
      }
    }
  }

  const turnNote = turn ? ` · turned ${turn * 90}° to read` : ''
  const unsure =
    result.confidence < SURE_ENOUGH
      ? 'The text was hard to read, so expect mistakes. A sharper, straight-on photo reads better.'
      : undefined

  if (params.output === 'text') {
    const out = textFile(file, [result.text.trim()])
    return { ...out, note: `${out.note}${turnNote}`, warning: unsure }
  }

  const { PDFDocument } = await pdfLib()
  const doc = await PDFDocument.create()
  const image = kind === 'png' ? await doc.embedPng(bytes) : await doc.embedJpg(bytes)

  // a phone photo has thousands of pixels a side; one point each would make a
  // page a metre tall, so the long side is brought down to an A4 page's
  const scale = Math.min(1, 842 / Math.max(image.width, image.height))
  const width = image.width * scale
  const height = image.height * scale
  const page = doc.addPage([width, height])
  page.drawImage(image, { x: 0, y: 0, width, height })
  // the layer is drawn stretched to the page, so the words still land on the pixels
  if (result.layer) await layerOnto(doc, 0, result.layer)

  const words = result.text.split(/\s+/).filter(Boolean).length
  return {
    file: await savePdf(doc, `${baseName(file.name)}-searchable.pdf`),
    sourceName: file.name,
    sourceSize: file.size,
    note: `${words} words · ${Math.round(result.confidence)}% sure${turnNote}`,
    warning: words ? unsure : 'No text was found in this image.',
  }
}

export async function runOcr(
  files: File[],
  params: OcrParams,
  onProgress?: Progress,
): Promise<OutputFile[]> {
  onProgress?.(0, files.length, 'Starting the reader')
  const engine = await startEngine(params, (label) => onProgress?.(0, files.length, label))

  try {
    const out = await eachFile(files, async (file, i) => {
      const report = (page: number, pages: number) =>
        onProgress?.(i, files.length, `${file.name} · page ${page + 1} of ${pages}`)

      return file.type === 'application/pdf'
        ? ocrPdf(file, engine, params, report)
        : ocrImage(file, engine, params)
    })
    onProgress?.(files.length, files.length, 'Done')
    return out
  } finally {
    await engine.close()
  }
}
