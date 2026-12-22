import type { OutputFile, Progress } from '@/ops/types'
import { jpegOrientation } from '@/ops/image/formats/exif'
import { runTransform } from '@/ops/image/engine/pool'
import { pdfLib, savePdf } from '../core/load'

export type PageSize = 'a4' | 'letter' | 'fit'
export type Orientation = 'auto' | 'portrait' | 'landscape'

export interface ImagesToPdfParams {
  pageSize: PageSize
  orientation: Orientation
  marginMm: number
  name?: string
}

const PT_PER_MM = 72 / 25.4
const SIZES: Record<Exclude<PageSize, 'fit'>, [number, number]> = {
  a4: [595.28, 841.89],
  letter: [612, 792],
}

export async function embeddableBytes(
  file: File,
): Promise<{ bytes: ArrayBuffer; kind: 'jpg' | 'png' }> {
  if (file.type === 'image/jpeg') {
    const bytes = await file.arrayBuffer()
    // Passed through untouched only when it is already the right way up. A
    // PDF ignores EXIF orientation, so a rotated phone photo is re-encoded,
    // which turns its pixels to match how every browser and phone shows it.
    if (jpegOrientation(new Uint8Array(bytes)) === 1) return { bytes, kind: 'jpg' }
    const r = await runTransform(file, { format: 'image/jpeg', quality: 0.92 })
    return { bytes: await r.blob.arrayBuffer(), kind: 'jpg' }
  }
  if (file.type === 'image/png') return { bytes: await file.arrayBuffer(), kind: 'png' }
  // pdf-lib only embeds JPEG and PNG, so re-encode anything else first
  const r = await runTransform(file, { format: 'image/jpeg', quality: 0.92 })
  return { bytes: await r.blob.arrayBuffer(), kind: 'jpg' }
}

export async function imagesToPdf(
  files: File[],
  params: ImagesToPdfParams,
  onProgress?: Progress,
): Promise<OutputFile> {
  const { PDFDocument } = await pdfLib()
  const doc = await PDFDocument.create()
  const margin = Math.max(0, params.marginMm) * PT_PER_MM

  for (const [i, file] of files.entries()) {
    onProgress?.(i, files.length, file.name)
    let image: Awaited<ReturnType<typeof doc.embedPng>>
    try {
      const { bytes, kind } = await embeddableBytes(file)
      image = kind === 'jpg' ? await doc.embedJpg(bytes) : await doc.embedPng(bytes)
    } catch {
      // the PDF library's own words here are about JPEG markers
      throw new Error(`${file.name} could not be read as a picture. It may be damaged.`)
    }
    const landscapeImage = image.width > image.height

    let pageW: number
    let pageH: number
    if (params.pageSize === 'fit') {
      pageW = image.width + margin * 2
      pageH = image.height + margin * 2
    } else {
      const [w, h] = SIZES[params.pageSize]
      const landscape =
        params.orientation === 'landscape' || (params.orientation === 'auto' && landscapeImage)
      ;[pageW, pageH] = landscape ? [h, w] : [w, h]
    }

    const boxW = pageW - margin * 2
    const boxH = pageH - margin * 2
    const scale = Math.min(
      boxW / image.width,
      boxH / image.height,
      params.pageSize === 'fit' ? 1 : Infinity,
    )
    const drawW = image.width * scale
    const drawH = image.height * scale

    const page = doc.addPage([pageW, pageH])
    page.drawImage(image, {
      x: (pageW - drawW) / 2,
      y: (pageH - drawH) / 2,
      width: drawW,
      height: drawH,
    })
  }

  onProgress?.(files.length, files.length, 'Writing')
  const file = await savePdf(doc, `${params.name?.trim().replace(/\.pdf$/i, '') || 'images'}.pdf`)
  return {
    file,
    sourceName: `${files.length} image${files.length === 1 ? '' : 's'}`,
    sourceSize: files.reduce((n, f) => n + f.size, 0),
    note: `${doc.getPageCount()} pp`,
  }
}
