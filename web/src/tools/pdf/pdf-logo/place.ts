import { plural } from '@/lib/format'
import type { OutputFile } from '@/ops/types'
import { pageView, preparePicture } from '@/ops/pdf/stamps/background'
import { loadPdf } from '@/ops/pdf/core/load'
import { stampImageAt, type Anchor, type PlacedBox } from '@/ops/pdf/core/stamp'

/**
 * One placement that means the same thing on any page.
 *
 * A box in fractions of the page would squash the logo as soon as a page has
 * another shape. So the width is kept as a share of the page, the height
 * follows the picture, and the position is a share of the space left over:
 * 0 is hard against the left or top edge, 1 against the right or bottom.
 */
export interface Spot {
  x: number
  y: number
  w: number
}

interface Size {
  width: number
  height: number
}

const unit = (value: number) => Math.min(1, Math.max(0, value))

export function boxOn(page: Size, spot: Spot, aspect: number): PlacedBox {
  const tall = (w: number) => (w * page.width) / aspect / page.height
  // a tall logo on a wide page would run off the bottom, so it is held to the page
  const w = tall(spot.w) > 1 ? spot.w / tall(spot.w) : spot.w
  const h = Math.min(1, tall(w))
  return { x: spot.x * (1 - w), y: spot.y * (1 - h), w, h }
}

export function spotOf(box: PlacedBox): Spot {
  return {
    x: box.w < 1 ? unit(box.x / (1 - box.w)) : 0,
    y: box.h < 1 ? unit(box.y / (1 - box.h)) : 0,
    w: box.w,
  }
}

/** Share of the free space left between a logo and the edge it sits against. */
const INSET = 0.04

export function spotAt(anchor: Anchor, w: number): Spot {
  if (anchor === 'center') return { x: 0.5, y: 0.5, w }
  const [vertical, horizontal] = anchor.split('-')
  return {
    x: horizontal === 'left' ? INSET : horizontal === 'right' ? 1 - INSET : 0.5,
    y: vertical === 'top' ? INSET : 1 - INSET,
    w,
  }
}

/** The page sizes as a reader sees them. */
export async function readPageSizes(file: File): Promise<Size[]> {
  const doc = await loadPdf(file)
  return doc.getPages().map((page) => {
    const { width, height } = pageView(page)
    return { width, height }
  })
}

/** Enough pixels for 300 dpi on a page A4 wide; more would only add weight. */
export function logoPixels(spot: Spot, aspect: number): number {
  const across = spot.w * 8.27 * 300
  return Math.round(Math.min(1600, Math.max(300, across, across / aspect)))
}

export interface LogoParams {
  /** a PNG, so see-through parts stay see-through */
  png: ArrayBuffer
  /** width divided by height */
  aspect: number
  spot: Spot
  opacity: number
  /** picks the 0-based pages once the page count is known; may throw with the reason */
  pagesFor: (pageCount: number) => number[]
}

export async function placeLogo(file: File, params: LogoParams): Promise<OutputFile> {
  const sizes = await readPageSizes(file)
  const boxes: Record<number, PlacedBox> = {}
  for (const index of params.pagesFor(sizes.length)) {
    if (sizes[index]) boxes[index] = boxOn(sizes[index], params.spot, params.aspect)
  }
  if (!Object.keys(boxes).length) {
    throw new Error(`it has ${plural(sizes.length, 'page')}, so none of the chosen pages are in it`)
  }
  return stampImageAt(file, { png: params.png, boxes, opacity: params.opacity, suffix: '-logo' })
}

export async function logoPng(source: File, spot: Spot, aspect: number): Promise<ArrayBuffer> {
  const { blob } = await preparePicture(source, { maxSide: logoPixels(spot, aspect), png: true })
  return blob.arrayBuffer()
}
