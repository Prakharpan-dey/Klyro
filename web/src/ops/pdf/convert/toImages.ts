import { extensionFor } from '@/lib/imageMath'
import { eachFile } from '@/ops/batch'
import type { OutputFile, Progress } from '@/ops/types'
import { baseName } from '@/ops/names'
import { closePdf, openPdf, renderPage } from '../core/pdfjs'

export interface PdfToImagesParams {
  format: 'image/jpeg' | 'image/png'
  dpi: number
  quality?: number
}

function canvasToBlob(canvas: HTMLCanvasElement, type: string, quality?: number) {
  return new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Encoding failed'))), type, quality),
  )
}

export async function pdfToImages(
  files: File[],
  params: PdfToImagesParams,
  onProgress?: Progress,
): Promise<OutputFile[]> {
  // opened up front so the progress can count pages across every file
  const opened = await Promise.allSettled(files.map((f) => openPdf(f)))
  const total = opened.reduce((n, d) => n + (d.status === 'fulfilled' ? d.value.numPages : 0), 0)
  let done = 0

  const results = await eachFile(files, async (file, fi) => {
    const state = opened[fi]
    if (state.status === 'rejected') throw state.reason
    const doc = state.value
    const pages: OutputFile[] = []
    const digits = String(doc.numPages).length
    for (let i = 0; i < doc.numPages; i++) {
      onProgress?.(done, total, `${file.name} · page ${i + 1}`)
      const canvas = await renderPage(doc, i, params.dpi / 72)
      const blob = await canvasToBlob(canvas, params.format, params.quality ?? 0.92)
      const name = `${baseName(file.name)}-${String(i + 1).padStart(digits, '0')}.${extensionFor(params.format)}`
      pages.push({
        file: new File([blob], name, { type: params.format }),
        sourceName: file.name,
        // share of the source, so totals stay meaningful
        sourceSize: Math.round(file.size / doc.numPages),
        width: canvas.width,
        height: canvas.height,
        note: `p${i + 1}`,
      })
      canvas.width = canvas.height = 0
      done++
      // let the UI breathe between pages
      await new Promise((r) => setTimeout(r, 0))
    }
    await closePdf(doc)
    return pages
  })

  onProgress?.(total, total, 'Done')
  return results
}
