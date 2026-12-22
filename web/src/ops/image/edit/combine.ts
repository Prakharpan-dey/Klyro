import { extensionFor, type ImageFormat } from '@/lib/imageMath'
import { baseName } from '@/ops/names'
import type { OutputFile, Progress } from '@/ops/types'
import { toDecodable } from '../formats/heic'
import { createCanvas, pickFormat, toBlob, type Context } from '../engine/pipeline'

/**
 * Putting several pictures into one, and one picture into several.
 *
 * The layout maths is plain functions over sizes, so it is tested in node and
 * the preview on screen uses exactly the numbers the real run does. Drawing
 * happens on a canvas at the end, one picture at a time.
 */

export interface Size {
  width: number
  height: number
}

export interface Placement {
  x: number
  y: number
  width: number
  height: number
}

/* ----------------------------------------------------------------- limits */

/** The largest canvas every desktop browser will allocate and read back. */
export const MAX_CANVAS_SIDE = 16384
export const MAX_CANVAS_AREA = 268_435_456

/** Why a canvas this size cannot be made, or null when it can. */
export function canvasProblem({ width, height }: Size): string | null {
  if (width > MAX_CANVAS_SIDE || height > MAX_CANVAS_SIDE) {
    return `The result would be ${width}×${height} px. Browsers stop at ${MAX_CANVAS_SIDE} px a side, so use fewer pictures, a grid, or turn on matching sizes.`
  }
  if (width * height > MAX_CANVAS_AREA) {
    return `The result would be ${((width * height) / 1e6).toFixed(0)} megapixels, past the ${(MAX_CANVAS_AREA / 1e6) | 0} a browser can hold.`
  }
  return null
}

/* ----------------------------------------------------------------- stitch */

export type StitchLayout = 'row' | 'column' | 'grid'
export type Align = 'start' | 'center' | 'end'

export interface StitchOptions {
  layout: StitchLayout
  /** grid only */
  columns: number
  gap: number
  align: Align
  /** scale to the first picture's height (row), width (column) or size (grid) */
  match: boolean
}

export interface StitchPlan extends Size {
  placements: Placement[]
}

function offset(space: number, used: number, align: Align): number {
  if (align === 'start') return 0
  const left = space - used
  return align === 'end' ? left : Math.floor(left / 2)
}

/** Where a picture goes inside a box: as large as fits, shape kept, aligned. */
export function fitInside(source: Size, box: Size, align: Align = 'center'): Placement {
  if (!source.width || !source.height) return { x: 0, y: 0, ...box }
  const scale = Math.min(box.width / source.width, box.height / source.height)
  const width = Math.max(1, Math.round(source.width * scale))
  const height = Math.max(1, Math.round(source.height * scale))
  return { x: offset(box.width, width, align), y: offset(box.height, height, align), width, height }
}

function scaled(s: Size, to: { width?: number; height?: number }): Size {
  if (to.height)
    return { width: Math.max(1, Math.round((s.width * to.height) / s.height)), height: to.height }
  if (to.width)
    return { width: to.width, height: Math.max(1, Math.round((s.height * to.width) / s.width)) }
  return s
}

export function planStitch(sizes: Size[], o: StitchOptions): StitchPlan {
  const gap = Math.max(0, Math.round(o.gap))
  if (!sizes.length) return { width: 0, height: 0, placements: [] }
  const first = sizes[0]

  if (o.layout === 'row' || o.layout === 'column') {
    const across = o.layout === 'row'
    const drawn = o.match
      ? sizes.map((s) => scaled(s, across ? { height: first.height } : { width: first.width }))
      : sizes
    const length =
      drawn.reduce((n, s) => n + (across ? s.width : s.height), 0) + gap * (sizes.length - 1)
    const thickness = Math.max(...drawn.map((s) => (across ? s.height : s.width)))
    let at = 0
    const placements = drawn.map((s) => {
      const cross = offset(thickness, across ? s.height : s.width, o.align)
      const p = across
        ? { x: at, y: cross, width: s.width, height: s.height }
        : { x: cross, y: at, width: s.width, height: s.height }
      at += (across ? s.width : s.height) + gap
      return p
    })
    return across
      ? { width: length, height: thickness, placements }
      : { width: thickness, height: length, placements }
  }

  const columns = Math.max(1, Math.min(sizes.length, Math.round(o.columns)))
  const rows = Math.ceil(sizes.length / columns)
  const colWidths = Array<number>(columns).fill(0)
  const rowHeights = Array<number>(rows).fill(0)
  sizes.forEach((s, i) => {
    const w = o.match ? first.width : s.width
    const h = o.match ? first.height : s.height
    colWidths[i % columns] = Math.max(colWidths[i % columns], w)
    rowHeights[Math.floor(i / columns)] = Math.max(rowHeights[Math.floor(i / columns)], h)
  })
  const xs = colWidths.map((_, c) => colWidths.slice(0, c).reduce((n, w) => n + w + gap, 0))
  const ys = rowHeights.map((_, r) => rowHeights.slice(0, r).reduce((n, h) => n + h + gap, 0))
  const placements = sizes.map((s, i) => {
    const c = i % columns
    const r = Math.floor(i / columns)
    const cell = { width: colWidths[c], height: rowHeights[r] }
    const inner = o.match
      ? fitInside(s, cell, o.align)
      : { x: offset(cell.width, s.width, o.align), y: offset(cell.height, s.height, o.align), ...s }
    return { x: xs[c] + inner.x, y: ys[r] + inner.y, width: inner.width, height: inner.height }
  })
  return {
    width: colWidths.reduce((n, w) => n + w, 0) + gap * (columns - 1),
    height: rowHeights.reduce((n, h) => n + h, 0) + gap * (rows - 1),
    placements,
  }
}

/* ------------------------------------------------------------------- grid */

/**
 * Cut positions along one side. Tiles differ by at most a pixel and the
 * leftover pixels are spread through the row instead of piling onto the last.
 */
export function splitEdges(total: number, parts: number): number[] {
  const n = Math.max(1, Math.round(parts))
  return Array.from({ length: n + 1 }, (_, i) => Math.round((i * total) / n))
}

export interface Tile extends Placement {
  /** 1-based, as in the file name */
  row: number
  col: number
}

export function gridTiles(size: Size, rows: number, cols: number): Tile[] {
  const xs = splitEdges(size.width, cols)
  const ys = splitEdges(size.height, rows)
  const tiles: Tile[] = []
  for (let r = 0; r < ys.length - 1; r++)
    for (let c = 0; c < xs.length - 1; c++)
      tiles.push({
        row: r + 1,
        col: c + 1,
        x: xs[c],
        y: ys[r],
        width: xs[c + 1] - xs[c],
        height: ys[r + 1] - ys[r],
      })
  return tiles
}

export function tileName(base: string, row: number, col: number, ext: string): string {
  return `${base}-r${row}c${col}.${ext}`
}

/* ---------------------------------------------------------------- compare */

/** "0%" only when nothing changed; a single pixel still shows as more than zero. */
export function percentChanged(changed: number, total: number): string {
  if (!total || !changed) return '0%'
  const pct = (changed / total) * 100
  if (pct < 0.01) return '<0.01%'
  if (changed === total) return '100%'
  return `${pct < 10 ? pct.toFixed(2) : pct.toFixed(1)}%`
}

/* ------------------------------------------------------------- rendering */

function context(canvas: ReturnType<typeof createCanvas>): Context {
  const ctx = canvas.getContext('2d') as Context | null
  if (!ctx) throw new Error('Canvas is not available')
  return ctx
}

async function bitmapOf(file: File): Promise<ImageBitmap> {
  try {
    return await createImageBitmap(await toDecodable(file), { imageOrientation: 'from-image' })
  } catch {
    throw new Error(`${file.name} could not be read as a picture.`)
  }
}

export interface StitchRender extends StitchOptions {
  format: ImageFormat
  /** a CSS colour, or null for transparent (JPG turns that white) */
  background: string | null
  quality?: number
}

export async function stitchImages(
  files: File[],
  sizes: Size[],
  o: StitchRender,
  onProgress?: Progress,
): Promise<OutputFile> {
  const plan = planStitch(sizes, o)
  const problem = canvasProblem(plan)
  if (problem) throw new Error(problem)

  const canvas = createCanvas(plan.width, plan.height)
  const ctx = context(canvas)
  const fill = o.background ?? (o.format === 'image/jpeg' ? '#ffffff' : null)
  if (fill) {
    ctx.fillStyle = fill
    ctx.fillRect(0, 0, plan.width, plan.height)
  }
  ctx.imageSmoothingQuality = 'high'
  for (const [i, file] of files.entries()) {
    onProgress?.(i, files.length + 1, file.name)
    const bitmap = await bitmapOf(file)
    const p = plan.placements[i]
    ctx.drawImage(bitmap, p.x, p.y, p.width, p.height)
    bitmap.close()
  }
  onProgress?.(files.length, files.length + 1, 'Writing the picture')
  const blob = await toBlob(canvas, o.format, o.quality ?? 0.92)
  return {
    file: new File([blob], `${baseName(files[0].name)}-stitched.${extensionFor(o.format)}`, {
      type: o.format,
    }),
    sourceName: files[0].name,
    sourceSize: files.reduce((n, f) => n + f.size, 0),
    width: plan.width,
    height: plan.height,
    note: `${files.length} pictures`,
  }
}

/**
 * Cuts the picture into rows × cols tiles in its own format (HEIC and others
 * become JPG). The picture is decoded once and every tile is cut straight from
 * that bitmap and encoded at the same time, rather than one after another.
 */
export async function splitIntoGrid(
  file: File,
  rows: number,
  cols: number,
  onProgress?: Progress,
): Promise<OutputFile[]> {
  const bitmap = await bitmapOf(file)
  try {
    const format = pickFormat('keep', file.type)
    const ext = extensionFor(format)
    const base = baseName(file.name)
    const tiles = gridTiles(bitmap, rows, cols)
    let done = 0
    onProgress?.(0, tiles.length, 'Cutting tiles')
    // Promise.all keeps the results in tile order whatever order they finish in
    return await Promise.all(
      tiles.map(async (t) => {
        const canvas = createCanvas(t.width, t.height)
        const ctx = context(canvas)
        // JPG has no transparency; lay see-through pixels on white as the other tools do
        if (format === 'image/jpeg') {
          ctx.fillStyle = '#ffffff'
          ctx.fillRect(0, 0, t.width, t.height)
        }
        ctx.drawImage(bitmap, t.x, t.y, t.width, t.height, 0, 0, t.width, t.height)
        const blob = await toBlob(canvas, format, 0.92)
        onProgress?.(++done, tiles.length, `Tile r${t.row}c${t.col}`)
        return {
          file: new File([blob], tileName(base, t.row, t.col, ext), { type: format }),
          sourceName: file.name,
          sourceSize: file.size,
          width: t.width,
          height: t.height,
        }
      }),
    )
  } finally {
    bitmap.close()
  }
}
