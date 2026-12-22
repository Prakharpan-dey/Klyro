import { createCanvas, type AnyCanvas, type Context } from './pipeline'
import {
  boxesForGauss,
  cloneRaster,
  createRaster,
  cropRaster,
  gaussianBlur,
  parseHex,
  type Raster,
  type Rgba,
} from './pixels'
// type-only: steps.ts imports this file, so a value import back would be a cycle
import type { StepFn } from './steps'

/**
 * Steps owned by the Edit tools (straighten, border, round corners, square
 * fit, transparent background, meme). Straighten and transparent background
 * use the core `rotate` and `colorKey` steps; the rest live here.
 *
 * The maths for each one is a pure helper (exported for the tests); the steps
 * only put the pixels where those helpers say. Border and round corners never
 * touch a canvas. Fit to square and meme do, synchronously, for scaling and
 * text, which works the same in a worker and on the main thread.
 */

const longSide = (img: Raster) => Math.max(img.width, img.height)
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n))

/* ----------------------------------------------------------------- canvas */

function context(canvas: AnyCanvas): Context {
  const ctx = canvas.getContext('2d', { willReadFrequently: true }) as Context | null
  if (!ctx) throw new Error('Canvas is not available')
  return ctx
}

function toCanvas(img: Raster): AnyCanvas {
  const canvas = createCanvas(img.width, img.height)
  context(canvas).putImageData(
    new ImageData(img.data as Uint8ClampedArray<ArrayBuffer>, img.width, img.height),
    0,
    0,
  )
  return canvas
}

function readCanvas(canvas: AnyCanvas): Raster {
  const { data } = context(canvas).getImageData(0, 0, canvas.width, canvas.height)
  return { data, width: canvas.width, height: canvas.height }
}

/* ------------------------------------------------------------ compositing */

/** Lay `src` over `dst` (in place) with its top-left at x, y; ordinary alpha blending. */
export function compositeOver(dst: Raster, src: Raster, x: number, y: number): Raster {
  const d = dst.data
  const s = src.data
  for (let row = 0; row < src.height; row++) {
    const ty = y + row
    if (ty < 0 || ty >= dst.height) continue
    for (let col = 0; col < src.width; col++) {
      const tx = x + col
      if (tx < 0 || tx >= dst.width) continue
      const si = (row * src.width + col) * 4
      const sa = s[si + 3] / 255
      if (sa === 0) continue
      const di = (ty * dst.width + tx) * 4
      if (sa === 1) {
        d[di] = s[si]
        d[di + 1] = s[si + 1]
        d[di + 2] = s[si + 2]
        d[di + 3] = 255
        continue
      }
      const da = d[di + 3] / 255
      const oa = sa + da * (1 - sa)
      for (let c = 0; c < 3; c++) d[di + c] = (s[si + c] * sa + d[di + c] * da * (1 - sa)) / oa
      d[di + 3] = oa * 255
    }
  }
  return dst
}

function fill(img: Raster, x0: number, y0: number, w: number, h: number, colour: Rgba) {
  for (let y = Math.max(0, y0); y < Math.min(img.height, y0 + h); y++)
    for (let x = Math.max(0, x0); x < Math.min(img.width, x0 + w); x++)
      img.data.set(colour, (y * img.width + x) * 4)
}

/** Gaussian blur of one channel (a shadow's alpha), by three running-sum box blurs. */
function blurChannel(src: Float32Array, w: number, h: number, sigma: number): Float32Array {
  if (sigma <= 0) return src
  const a = new Float32Array(src)
  const b = new Float32Array(src.length)
  const pass = (from: Float32Array, to: Float32Array, r: number, horizontal: boolean) => {
    const lines = horizontal ? h : w
    const len = horizontal ? w : h
    const step = horizontal ? 1 : w
    const span = 2 * r + 1
    for (let line = 0; line < lines; line++) {
      const base = horizontal ? line * w : line
      // outside the picture counts as empty, so a shadow fades out rather than smearing
      const at = (k: number) => (k < 0 || k >= len ? 0 : from[base + k * step])
      let sum = 0
      for (let k = -r; k <= r; k++) sum += at(k)
      for (let k = 0; k < len; k++) {
        to[base + k * step] = sum / span
        sum += at(k + r + 1) - at(k - r)
      }
    }
  }
  for (const size of boxesForGauss(sigma)) {
    const r = (size - 1) / 2
    pass(a, b, r, true)
    pass(b, a, r, false)
  }
  return a
}

/* ----------------------------------------------------------------- border */

export interface ShadowParams {
  /** blur radius, CSS-style (twice the Gaussian sigma), fraction of the longer side */
  blur: number
  /** offset to the right and down, fraction of the longer side */
  x: number
  y: number
  /** 0…1 */
  opacity: number
}

export interface BorderParams {
  /** space between the picture and the border, fraction of the longer side */
  padding: number
  /** border thickness, fraction of the longer side */
  border: number
  borderColour: string
  /** colour of the padding; left out, the padding is transparent */
  paddingColour?: string
  shadow?: ShadowParams
}

export interface BorderLayout {
  width: number
  height: number
  /** the framed card: picture, padding and border */
  card: { x: number; y: number; width: number; height: number }
  /** where the picture sits inside the card */
  inset: number
  /** shadow sizes in pixels, when there is one */
  shadow?: { blur: number; x: number; y: number }
}

/** How far a blur of this CSS radius visibly reaches: three sigma. */
export const shadowReach = (blur: number) => Math.ceil(blur * 1.5)

/**
 * Clear the card's own rectangle from a shadow mask, as a CSS box-shadow
 * does: the shadow only shows outside the box, so see-through padding inside
 * the frame stays see-through.
 */
export function cutOut(
  mask: Float32Array,
  width: number,
  r: { x: number; y: number; width: number; height: number },
): Float32Array {
  const height = mask.length / width
  for (let y = Math.max(0, r.y); y < Math.min(height, r.y + r.height); y++)
    mask.fill(0, y * width + Math.max(0, r.x), y * width + Math.min(width, r.x + r.width))
  return mask
}

/** Canvas size and placements, in whole pixels, for a picture w×h. Lengths in pixels. */
export function borderLayout(
  w: number,
  h: number,
  p: { padding: number; border: number; shadow?: { blur: number; x: number; y: number } },
): BorderLayout {
  const inset = Math.max(0, Math.round(p.padding)) + Math.max(0, Math.round(p.border))
  const card = { x: 0, y: 0, width: w + 2 * inset, height: h + 2 * inset }
  if (!p.shadow) return { width: card.width, height: card.height, card, inset }
  const blur = Math.max(0, p.shadow.blur)
  const sx = Math.round(p.shadow.x)
  const sy = Math.round(p.shadow.y)
  const reach = shadowReach(blur)
  // the canvas grows on each side just as far as the shadow spills past the card
  const left = Math.max(0, reach - sx)
  const right = Math.max(0, reach + sx)
  const top = Math.max(0, reach - sy)
  const bottom = Math.max(0, reach + sy)
  card.x = left
  card.y = top
  return {
    width: card.width + left + right,
    height: card.height + top + bottom,
    card,
    inset,
    shadow: { blur, x: sx, y: sy },
  }
}

export function addBorder(img: Raster, p: BorderParams): Raster {
  const L = longSide(img)
  const pad = Math.round(p.padding * L)
  const bw = Math.round(p.border * L)
  const shadow =
    p.shadow && p.shadow.opacity > 0
      ? { blur: p.shadow.blur * L, x: p.shadow.x * L, y: p.shadow.y * L }
      : undefined
  const layout = borderLayout(img.width, img.height, { padding: pad, border: bw, shadow })
  const { card } = layout

  const framed = createRaster(card.width, card.height)
  if (bw > 0) fill(framed, 0, 0, card.width, card.height, parseHex(p.borderColour))
  fill(
    framed,
    bw,
    bw,
    card.width - 2 * bw,
    card.height - 2 * bw,
    p.paddingColour ? parseHex(p.paddingColour) : [0, 0, 0, 0],
  )
  compositeOver(framed, img, layout.inset, layout.inset)
  if (!layout.shadow || !p.shadow) return framed

  const { width: W, height: H } = layout
  const mask = new Float32Array(W * H)
  const ox = card.x + layout.shadow.x
  const oy = card.y + layout.shadow.y
  for (let y = 0; y < card.height; y++) {
    const ty = oy + y
    if (ty < 0 || ty >= H) continue
    for (let x = 0; x < card.width; x++) {
      const tx = ox + x
      if (tx < 0 || tx >= W) continue
      mask[ty * W + tx] = framed.data[(y * card.width + x) * 4 + 3] / 255
    }
  }
  const soft = blurChannel(mask, W, H, layout.shadow.blur / 2)
  cutOut(soft, W, card)
  const out = createRaster(W, H)
  const opacity = clamp(p.shadow.opacity, 0, 1)
  for (let i = 0; i < soft.length; i++) out.data[i * 4 + 3] = soft[i] * opacity * 255
  return compositeOver(out, framed, card.x, card.y)
}

/* ---------------------------------------------------------- round corners */

/** The centred square a circle crop takes from a w×h picture. */
export function circleSquare(w: number, h: number): { x: number; y: number; size: number } {
  const size = Math.min(w, h)
  return { x: Math.floor((w - size) / 2), y: Math.floor((h - size) / 2), size }
}

/** How much of pixel (x, y) lies inside a w×h rectangle with corners of radius r, 0…1. */
export function cornerCoverage(x: number, y: number, w: number, h: number, r: number): number {
  if (r <= 0) return 1
  const px = x + 0.5
  const py = y + 0.5
  const cx = px < r ? r : px > w - r ? w - r : null
  const cy = py < r ? r : py > h - r ? h - r : null
  if (cx === null || cy === null) return 1
  // distance from the arc, softened over one pixel so the edge is smooth
  return clamp(r - Math.hypot(px - cx, py - cy) + 0.5, 0, 1)
}

export interface RoundParams {
  /** corner radius as a fraction of the shorter side, 0…0.5 */
  radius: number
  /** centre-crop to a square and clip to a circle */
  circle?: boolean
}

export function roundCorners(img: Raster, p: RoundParams): Raster {
  let out: Raster
  let r: number
  if (p.circle) {
    const sq = circleSquare(img.width, img.height)
    out = cropRaster(img, { x: sq.x, y: sq.y, width: sq.size, height: sq.size })
    r = sq.size / 2
  } else {
    out = cloneRaster(img)
    r = clamp(p.radius, 0, 0.5) * Math.min(img.width, img.height)
  }
  const { width: w, height: h, data: d } = out
  if (r <= 0) return out
  const band = Math.ceil(r)
  for (let y = 0; y < h; y++) {
    // only the corner bands need checking
    const edgeRow = y < band || y >= h - band
    if (!edgeRow) continue
    for (let x = 0; x < w; x++) {
      if (x >= band && x < w - band) continue
      const c = cornerCoverage(x, y, w, h, r)
      if (c < 1) d[(y * w + x) * 4 + 3] *= c
    }
  }
  return out
}

/* ---------------------------------------------------------- fit to square */

export interface FitBox {
  /** the output canvas */
  width: number
  height: number
  /** where the whole picture is drawn on it */
  x: number
  y: number
  drawWidth: number
  drawHeight: number
}

/**
 * The smallest canvas of the given width:height ratio that holds a w×h
 * picture whole, with the picture centred; scaled so its longer side is
 * `size` when that is given.
 */
export function fitBox(w: number, h: number, ratio: number, size?: number): FitBox {
  let W: number
  let H: number
  if (ratio >= w / h) {
    H = h
    W = h * ratio
  } else {
    W = w
    H = w / ratio
  }
  const k = size ? size / Math.max(W, H) : 1
  const width = Math.max(1, Math.round(W * k))
  const height = Math.max(1, Math.round(H * k))
  // the picture keeps its own shape; only the canvas follows the ratio
  const drawWidth = Math.min(width, w * k)
  const drawHeight = Math.min(height, h * k)
  return {
    width,
    height,
    x: (width - drawWidth) / 2,
    y: (height - drawHeight) / 2,
    drawWidth,
    drawHeight,
  }
}

/** Where a w×h picture is drawn to cover a W×H canvas entirely (centred, edges cut). */
export function coverBox(w: number, h: number, W: number, H: number) {
  const k = Math.max(W / w, H / h)
  const width = w * k
  const height = h * k
  return { x: (W - width) / 2, y: (H - height) / 2, width, height }
}

export interface FitParams {
  /** width over height of the output */
  ratio: number
  background: 'blur' | 'colour' | 'none'
  colour?: string
  /** the output's longer side in pixels; left out, the picture keeps its size */
  size?: number
}

/**
 * A touch darker, so the sharp picture on top stands forward. Alpha is left
 * as the blur made it: where the picture is see-through the backdrop is too,
 * rather than black.
 */
export function shadeBackdrop(img: Raster, k = 0.85): Raster {
  const d = img.data
  for (let i = 0; i < d.length; i += 4) {
    d[i] *= k
    d[i + 1] *= k
    d[i + 2] *= k
  }
  return img
}

/** The blurred backdrop is worked at this size, then stretched; it is a blur anyway. */
const BACKDROP_SIDE = 96

export function fitToRatio(img: Raster, p: FitParams): Raster {
  const box = fitBox(img.width, img.height, p.ratio, p.size)
  const canvas = createCanvas(box.width, box.height)
  const ctx = context(canvas)
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  const source = toCanvas(img)

  if (p.background === 'colour') {
    ctx.fillStyle = p.colour ?? '#ffffff'
    ctx.fillRect(0, 0, box.width, box.height)
  } else if (p.background === 'blur') {
    const k = BACKDROP_SIDE / Math.max(box.width, box.height)
    const small = createCanvas(
      Math.max(1, Math.round(box.width * k)),
      Math.max(1, Math.round(box.height * k)),
    )
    const sctx = context(small)
    sctx.imageSmoothingQuality = 'high'
    const c = coverBox(img.width, img.height, small.width, small.height)
    sctx.drawImage(source, c.x, c.y, c.width, c.height)
    const blurred = shadeBackdrop(gaussianBlur(readCanvas(small), BACKDROP_SIDE * 0.05))
    ctx.drawImage(toCanvas(blurred), 0, 0, box.width, box.height)
  }
  ctx.drawImage(source, box.x, box.y, box.drawWidth, box.drawHeight)
  return readCanvas(canvas)
}

/* ------------------------------------------------------------------- meme */

/**
 * Break text into lines no wider than `maxWidth`, by words; a word that is
 * wider on its own is broken between letters. Line breaks in the text stay.
 */
export function wrapLines(
  text: string,
  maxWidth: number,
  measure: (s: string) => number,
): string[] {
  const lines: string[] = []
  for (const para of text.split(/\r?\n/)) {
    const words = para.split(/\s+/).filter(Boolean)
    if (!words.length) {
      if (lines.length) lines.push('')
      continue
    }
    let line = ''
    for (const word of words) {
      const next = line ? `${line} ${word}` : word
      if (measure(next) <= maxWidth) {
        line = next
        continue
      }
      if (line) lines.push(line)
      line = ''
      if (measure(word) <= maxWidth) {
        line = word
        continue
      }
      // one long word: as many letters per line as fit, at least one
      for (const ch of word) {
        if (line && measure(line + ch) > maxWidth) {
          lines.push(line)
          line = ''
        }
        line += ch
      }
    }
    if (line) lines.push(line)
  }
  // trailing blank lines from the text add nothing but height
  while (lines.length && !lines[lines.length - 1]) lines.pop()
  return lines
}

export interface MemeBox {
  text: string
  /** centre of the text block, fractions of the width and height */
  x: number
  y: number
}

export interface MemeParams {
  top: string
  bottom: string
  boxes?: MemeBox[]
  /** letter height as a fraction of the shorter side */
  size: number
  uppercase?: boolean
}

export interface MemeLine {
  text: string
  /** centre x and top y of the line, in pixels */
  x: number
  y: number
}

export interface MemeLayout {
  fontSize: number
  lineHeight: number
  outline: number
  lines: MemeLine[]
}

/** Top and bottom text wrap at this share of the width, added boxes at this one. */
export const EDGE_WIDTH = 0.92
export const BOX_WIDTH = 0.6

/** Every line of a meme, placed, for a w×h picture; `measure` gives a string's width at the font size. */
export function memeLayout(
  w: number,
  h: number,
  p: MemeParams,
  measure: (s: string) => number,
): MemeLayout {
  const fontSize = Math.max(8, Math.round(p.size * Math.min(w, h)))
  const lineHeight = fontSize * 1.12
  const outline = Math.max(1, fontSize / 8)
  const margin = Math.round(fontSize * 0.3 + outline)
  const prep = (s: string) => (p.uppercase ? s.toUpperCase() : s)
  const wrap = (s: string, share: number) => wrapLines(prep(s), w * share - 2 * outline, measure)
  const lines: MemeLine[] = []

  wrap(p.top, EDGE_WIDTH).forEach((text, i) =>
    lines.push({ text, x: w / 2, y: margin + i * lineHeight }),
  )
  const bottom = wrap(p.bottom, EDGE_WIDTH)
  bottom.forEach((text, i) =>
    lines.push({ text, x: w / 2, y: h - margin - (bottom.length - i) * lineHeight }),
  )
  for (const box of p.boxes ?? []) {
    const block = wrap(box.text, BOX_WIDTH)
    const top = box.y * h - (block.length * lineHeight) / 2
    block.forEach((text, i) => lines.push({ text, x: box.x * w, y: top + i * lineHeight }))
  }
  return { fontSize, lineHeight, outline, lines }
}

/** No web fonts in a worker: Impact where the system has it, then the heaviest sans around. */
export const MEME_FONT = 'Impact, Haettenschweiler, "Arial Narrow Bold", "Arial Black", sans-serif'

export function drawMeme(img: Raster, p: MemeParams): Raster {
  const canvas = toCanvas(img)
  const ctx = context(canvas)
  ctx.font = `bold ${Math.max(8, Math.round(p.size * Math.min(img.width, img.height)))}px ${MEME_FONT}`
  const layout = memeLayout(img.width, img.height, p, (s) => ctx.measureText(s).width)
  if (!layout.lines.length) return img
  ctx.textAlign = 'center'
  ctx.textBaseline = 'top'
  ctx.lineJoin = 'round'
  ctx.miterLimit = 2
  ctx.lineWidth = layout.outline * 2
  ctx.strokeStyle = '#000000'
  ctx.fillStyle = '#ffffff'
  // the lines sit a little low in the box with a top baseline; nudge them up
  const lift = layout.fontSize * 0.04
  for (const line of layout.lines) ctx.strokeText(line.text, line.x, line.y - lift)
  for (const line of layout.lines) ctx.fillText(line.text, line.x, line.y - lift)
  return readCanvas(canvas)
}

/* --------------------------------------------------------------- registry */

export const editSteps: Record<string, StepFn> = {
  border: addBorder,
  roundCorners,
  fitToRatio,
  meme: drawMeme,
}
