import { toDecodable } from '@/ops/image/formats/heic'
import {
  FAVICON_PNGS,
  ICO_SIZES,
  squarePlacement,
  webManifest,
  writeIco,
  type ManifestInput,
  type SquareMode,
} from '@/ops/image/formats/ico'
import { createCanvas, toBlob, type AnyCanvas, type Context } from '@/ops/image/engine/pipeline'
import { svgSize } from '@/ops/image/formats/svg'

/**
 * Drawing the favicon set. Browser only: SVG goes through an <img>, since
 * createImageBitmap will not take one, and everything else through
 * createImageBitmap (HEIC via the shared decoder).
 */

export interface Source {
  image: CanvasImageSource
  width: number
  height: number
  release: () => void
}

/** SVGs are drawn this big first, so the 512 px icon is still sharp. */
const SVG_SIDE = 1024
/** every size is resampled from a square master this big */
const MASTER = 512

async function loadSvg(file: File): Promise<Source> {
  const text = await file.text()
  const natural = svgSize(text)
  const scale = SVG_SIDE / Math.max(natural.width, natural.height)
  const width = Math.max(1, Math.round(natural.width * scale))
  const height = Math.max(1, Math.round(natural.height * scale))

  const doc = new DOMParser().parseFromString(text, 'image/svg+xml')
  const root = doc.documentElement
  if (doc.querySelector('parsererror') || root.localName !== 'svg') {
    throw new Error('This SVG could not be read; it may be damaged.')
  }
  if (!root.hasAttribute('viewBox')) {
    root.setAttribute('viewBox', `0 0 ${natural.width} ${natural.height}`)
  }
  root.setAttribute('width', String(width))
  root.setAttribute('height', String(height))
  const url = URL.createObjectURL(
    new Blob([new XMLSerializer().serializeToString(doc)], { type: 'image/svg+xml' }),
  )
  try {
    const image = await new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image()
      img.onload = () => resolve(img)
      img.onerror = () => reject(new Error('This SVG could not be drawn'))
      img.src = url
    })
    // the drawing keeps reading from its URL, so it is freed with the source
    return { image, width, height, release: () => URL.revokeObjectURL(url) }
  } catch (err) {
    URL.revokeObjectURL(url)
    throw err
  }
}

export async function loadSource(file: File): Promise<Source> {
  if (file.type === 'image/svg+xml' || /\.svg$/i.test(file.name)) return loadSvg(file)
  const bitmap = await createImageBitmap(await toDecodable(file), {
    imageOrientation: 'from-image',
  })
  return {
    image: bitmap,
    width: bitmap.width,
    height: bitmap.height,
    release: () => bitmap.close(),
  }
}

export interface FaviconOptions {
  mode: SquareMode
  /** fills the square behind the picture; undefined keeps it transparent */
  background?: string
}

function context(canvas: AnyCanvas): Context {
  const ctx = canvas.getContext('2d') as Context | null
  if (!ctx) throw new Error('Canvas is not available')
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  return ctx
}

function master(source: Source, options: FaviconOptions): AnyCanvas {
  const canvas = createCanvas(MASTER, MASTER)
  const ctx = context(canvas)
  if (options.background) {
    ctx.fillStyle = options.background
    ctx.fillRect(0, 0, MASTER, MASTER)
  }
  const p = squarePlacement(source.width, source.height, MASTER, options.mode)
  ctx.drawImage(source.image, p.sx, p.sy, p.sw, p.sh, p.dx, p.dy, p.dw, p.dh)
  return canvas
}

/** Halve until close, then one last step: a single 512 → 16 jump would alias badly. */
function downscale(from: AnyCanvas, side: number, fill?: string): AnyCanvas {
  let current = from
  while (current.width / 2 >= side) {
    const half = createCanvas(current.width / 2, current.height / 2)
    context(half).drawImage(current, 0, 0, half.width, half.height)
    current = half
  }
  const out = createCanvas(side, side)
  const ctx = context(out)
  if (fill) {
    ctx.fillStyle = fill
    ctx.fillRect(0, 0, side, side)
  }
  ctx.drawImage(current, 0, 0, side, side)
  return out
}

/** Every size the set needs, as PNG blobs keyed by side. */
export async function renderSizes(
  source: Source,
  options: FaviconOptions,
): Promise<Map<number, Blob>> {
  const big = master(source, options)
  const sides = [...new Set([...ICO_SIZES, ...FAVICON_PNGS.map((p) => p.size)])]
  // draw everything first, then encode in parallel: each encode waits on the
  // browser, and one after another they add up
  const canvases = sides.map((side) => {
    // iOS paints a transparent touch icon on black, so it always gets a background
    const fill = side === 180 && !options.background ? '#ffffff' : undefined
    return side === MASTER && !fill ? big : downscale(big, side, fill)
  })
  const blobs = await Promise.all(canvases.map((c) => toBlob(c, 'image/png')))
  const out = new Map<number, Blob>()
  sides.forEach((side, i) => out.set(side, blobs[i]))
  return out
}

export async function buildFaviconZip(
  sizes: Map<number, Blob>,
  manifest: ManifestInput,
): Promise<{ zip: File; files: File[] }> {
  const bytes = async (side: number) => new Uint8Array(await sizes.get(side)!.arrayBuffer())
  const ico = writeIco(
    await Promise.all(ICO_SIZES.map(async (size) => ({ size, png: await bytes(size) }))),
  )
  const files: File[] = [
    new File([ico as Uint8Array<ArrayBuffer>], 'favicon.ico', { type: 'image/x-icon' }),
    ...FAVICON_PNGS.map((p) => new File([sizes.get(p.size)!], p.name, { type: 'image/png' })),
    new File([webManifest(manifest)], 'site.webmanifest', { type: 'application/manifest+json' }),
  ]
  const { default: JSZip } = await import('jszip')
  const zip = new JSZip()
  for (const f of files) zip.file(f.name, f)
  const blob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' })
  return { zip: new File([blob], 'favicon.zip', { type: 'application/zip' }), files }
}
