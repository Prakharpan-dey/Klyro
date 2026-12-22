import type { ImageFormat } from '@/lib/imageMath'
import { toDecodable } from '../formats/heic'
import { createCanvas, pickFormat, toBlob, type AnyCanvas, type Context } from './pipeline'
import type { Raster } from './pixels'
import { applySteps, type Step } from './steps'

/**
 * Between files and rasters: decode any picture the site reads (HEIC
 * included) to RGBA pixels, and write pixels back out as an image file.
 * Works in a worker (OffscreenCanvas) and on the main thread.
 */

export interface Decoded {
  raster: Raster
  /** the picture's own size, before any scaling down for a preview */
  sourceWidth: number
  sourceHeight: number
}

function context(canvas: AnyCanvas): Context {
  const ctx = canvas.getContext('2d', { willReadFrequently: true }) as Context | null
  if (!ctx) throw new Error('Canvas is not available')
  return ctx
}

/** Decode to pixels; with `maxSide`, scale down so the longer side is at most that. */
export async function decodeImage(blob: Blob, maxSide?: number): Promise<Decoded> {
  const bitmap = await createImageBitmap(await toDecodable(blob), {
    imageOrientation: 'from-image',
  })
  try {
    const long = Math.max(bitmap.width, bitmap.height)
    const scale = maxSide && long > maxSide ? maxSide / long : 1
    const width = Math.max(1, Math.round(bitmap.width * scale))
    const height = Math.max(1, Math.round(bitmap.height * scale))
    const ctx = context(createCanvas(width, height))
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(bitmap, 0, 0, width, height)
    const { data } = ctx.getImageData(0, 0, width, height)
    return {
      raster: { data, width, height },
      sourceWidth: bitmap.width,
      sourceHeight: bitmap.height,
    }
  } finally {
    bitmap.close()
  }
}

export function rasterToCanvas(r: Raster, background?: string): AnyCanvas {
  const canvas = createCanvas(r.width, r.height)
  const ctx = context(canvas)
  const image = new ImageData(r.data as Uint8ClampedArray<ArrayBuffer>, r.width, r.height)
  if (!background) {
    ctx.putImageData(image, 0, 0)
    return canvas
  }
  // putImageData replaces pixels rather than drawing over them, so go via a second canvas
  const layer = createCanvas(r.width, r.height)
  context(layer).putImageData(image, 0, 0)
  ctx.fillStyle = background
  ctx.fillRect(0, 0, r.width, r.height)
  ctx.drawImage(layer, 0, 0)
  return canvas
}

/** JPEG has no transparency, so transparent pixels are laid on white first. */
export function encodeImage(r: Raster, format: ImageFormat, quality = 0.92): Promise<Blob> {
  const canvas = rasterToCanvas(r, format === 'image/jpeg' ? '#ffffff' : undefined)
  return toBlob(canvas, format, quality)
}

export interface RasterJob {
  steps: Step[]
  /** 'keep' writes the source format back; tools that add transparency should ask for PNG */
  format: ImageFormat | 'keep'
  quality?: number
}

export interface RasterResult {
  blob: Blob
  width: number
  height: number
}

export async function runRasterJob(file: Blob, job: RasterJob): Promise<RasterResult> {
  const { raster } = await decodeImage(file)
  const out = applySteps(raster, job.steps)
  const blob = await encodeImage(out, pickFormat(job.format, file.type), job.quality)
  return { blob, width: out.width, height: out.height }
}
