import { baseName } from '@/ops/names'
import { gifFrames } from '@/ops/image/formats/gifDecode'
import { encodeImage } from '@/ops/image/engine/raster'
import type { OutputFile, Progress } from '@/ops/types'

/** Which frames "every Nth" keeps, counted from the first, 0-based. */
export function keptFrames(count: number, every: number): number[] {
  const step = Math.max(1, Math.round(every) || 1)
  const out: number[] = []
  for (let i = 0; i < count; i += step) out.push(i)
  return out
}

export function frameName(base: string, index: number, count: number): string {
  return `${base}-${String(index + 1).padStart(Math.max(3, String(count).length), '0')}.png`
}

/**
 * Replays the GIF frame by frame and writes the kept ones as PNGs into a zip.
 * Frames are encoded as they are decoded, so only one is in memory at a time.
 */
export async function extractGifFrames(
  file: File,
  every: number,
  frameCount: number,
  onProgress?: Progress,
  signal?: AbortSignal,
): Promise<OutputFile> {
  const bytes = new Uint8Array(await file.arrayBuffer())
  const keep = new Set(keptFrames(frameCount, every))
  const base = baseName(file.name)
  const { default: JSZip } = await import('jszip')
  const zip = new JSZip()

  let written = 0
  for (const frame of gifFrames(bytes)) {
    if (signal?.aborted) throw new Error('Stopped.')
    if (!keep.has(frame.index)) continue
    const png = await encodeImage(frame.image, 'image/png')
    zip.file(frameName(base, frame.index, frameCount), png)
    written++
    onProgress?.(written, keep.size + 1, `Frame ${frame.index + 1} of ${frameCount}`)
  }

  onProgress?.(keep.size, keep.size + 1, 'Packing the zip')
  // PNG is already compressed; deflating it again only costs time
  const blob = await zip.generateAsync({ type: 'blob', compression: 'STORE' })
  return {
    file: new File([blob], `${base}-frames.zip`, { type: 'application/zip' }),
    sourceName: file.name,
    sourceSize: file.size,
    note: `${written} PNG frame${written === 1 ? '' : 's'}`,
  }
}
