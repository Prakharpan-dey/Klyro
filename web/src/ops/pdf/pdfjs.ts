import type { PDFDocumentProxy } from 'pdfjs-dist'
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'

let lib: Promise<typeof import('pdfjs-dist')> | null = null

function pdfjs() {
  lib ??= import('pdfjs-dist').then((m) => {
    m.GlobalWorkerOptions.workerSrc = workerUrl
    return m
  })
  return lib
}

export async function openPdf(file: Blob): Promise<PDFDocumentProxy> {
  const { getDocument } = await pdfjs()
  const data = new Uint8Array(await file.arrayBuffer())
  try {
    return await getDocument({ data }).promise
  } catch (err) {
    // pdf.js's own messages ("No password given") mean nothing to the person who
    // dropped the file
    const name = file instanceof File ? file.name : 'This file'
    if (err instanceof Error && err.name === 'PasswordException') {
      const locked = new Error(
        `${name} is password protected. Save an unlocked copy with Decrypt first`,
      )
      // the name is how callers with an answer of their own tell it apart
      locked.name = err.name
      throw locked
    }
    throw new Error(`${name} could not be read as a PDF. It may be damaged, or not a PDF at all.`)
  }
}

export function closePdf(doc: PDFDocumentProxy) {
  return doc.loadingTask.destroy()
}

/** Renders a page onto a new canvas. `scale` 1 = 72 dpi. */
export async function renderPage(
  doc: PDFDocumentProxy,
  index: number,
  scale: number,
  /** a CSS colour; 'transparent' keeps the parts nothing is drawn on clear */
  background = '#ffffff',
): Promise<HTMLCanvasElement> {
  const page = await doc.getPage(index + 1)
  const viewport = page.getViewport({ scale })
  const canvas = document.createElement('canvas')
  canvas.width = Math.ceil(viewport.width)
  canvas.height = Math.ceil(viewport.height)
  // The print intent renders without requestAnimationFrame, so it keeps going
  // when the tab is in the background instead of stalling until it is visible again.
  // pdf.js makes an opaque context for a canvas it is handed, which turns
  // transparent parts black; a see-through render needs its own context
  const target =
    background === 'transparent'
      ? { canvas: null, canvasContext: canvas.getContext('2d')! }
      : { canvas }
  await page.render({ ...target, viewport, background, intent: 'print' }).promise
  page.cleanup()
  return canvas
}

/** Renders a page scaled to a target pixel width, for thumbnails. */
export async function renderThumbnail(doc: PDFDocumentProxy, index: number, width: number) {
  const page = await doc.getPage(index + 1)
  const base = page.getViewport({ scale: 1 })
  return renderPage(doc, index, (width * (window.devicePixelRatio || 1)) / base.width)
}
