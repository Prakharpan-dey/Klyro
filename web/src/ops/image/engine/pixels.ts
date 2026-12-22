/**
 * Per-pixel maths for the image editing tools.
 *
 * Everything here works on a plain `{ data, width, height }` (RGBA, 8 bits a
 * channel, rows top to bottom), the same layout as the browser's ImageData,
 * so it runs the same in a worker, on the main thread and in node tests.
 * Nothing touches a canvas: decoding and encoding live in raster.ts.
 */

export interface Raster {
  data: Uint8ClampedArray
  width: number
  height: number
}

export interface Rect {
  x: number
  y: number
  width: number
  height: number
}

export type Rgba = [number, number, number, number]

export function createRaster(width: number, height: number, fill?: Rgba): Raster {
  const data = new Uint8ClampedArray(width * height * 4)
  if (fill) {
    for (let i = 0; i < data.length; i += 4) {
      data[i] = fill[0]
      data[i + 1] = fill[1]
      data[i + 2] = fill[2]
      data[i + 3] = fill[3]
    }
  }
  return { data, width, height }
}

export function cloneRaster(img: Raster): Raster {
  return { data: new Uint8ClampedArray(img.data), width: img.width, height: img.height }
}

/** `#rgb`, `#rrggbb` or `#rrggbbaa` to RGBA; anything else is black. */
export function parseHex(hex: string): Rgba {
  let h = hex.trim().replace(/^#/, '')
  if (h.length === 3) h = [...h].map((c) => c + c).join('')
  if (!/^[0-9a-f]{6}([0-9a-f]{2})?$/i.test(h)) return [0, 0, 0, 255]
  const n = (i: number) => parseInt(h.slice(i, i + 2), 16)
  return [n(0), n(2), n(4), h.length === 8 ? n(6) : 255]
}

export function toHex([r, g, b]: Rgba | [number, number, number]): string {
  return '#' + [r, g, b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')
}

/** Rec. 709 luma, 0–255. */
export function luma(r: number, g: number, b: number): number {
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

/* ------------------------------------------------------------------ adjust */

export interface Adjustments {
  /** each −100…100, 0 leaves the picture alone */
  brightness?: number
  contrast?: number
  saturation?: number
  exposure?: number
  warmth?: number
  /** degrees, −180…180 */
  hue?: number
}

/** A 3×3 colour matrix plus an offset, applied as out = M·in + k. */
type Matrix = [number, number, number, number, number, number, number, number, number]

const IDENTITY: Matrix = [1, 0, 0, 0, 1, 0, 0, 0, 1]

function multiply(a: Matrix, b: Matrix): Matrix {
  const out = new Array(9).fill(0) as Matrix
  for (let r = 0; r < 3; r++)
    for (let c = 0; c < 3; c++)
      for (let k = 0; k < 3; k++) out[r * 3 + c] += a[r * 3 + k] * b[k * 3 + c]
  return out
}

function saturationMatrix(s: number): Matrix {
  const [lr, lg, lb] = [0.2126, 0.7152, 0.0722]
  const t = 1 - s
  return [lr * t + s, lg * t, lb * t, lr * t, lg * t + s, lb * t, lr * t, lg * t, lb * t + s]
}

function hueMatrix(degrees: number): Matrix {
  const a = (degrees * Math.PI) / 180
  const c = Math.cos(a)
  const s = Math.sin(a)
  // the usual luminance-preserving hue turn, as in the CSS hue-rotate filter
  return [
    0.213 + c * 0.787 - s * 0.213,
    0.715 - c * 0.715 - s * 0.715,
    0.072 - c * 0.072 + s * 0.928,
    0.213 - c * 0.213 + s * 0.143,
    0.715 + c * 0.285 + s * 0.14,
    0.072 - c * 0.072 - s * 0.283,
    0.213 - c * 0.213 - s * 0.787,
    0.715 - c * 0.715 + s * 0.715,
    0.072 + c * 0.928 + s * 0.072,
  ]
}

/** Exposure, brightness, contrast, warmth, then saturation and hue, in that order. */
export function adjust(img: Raster, a: Adjustments): Raster {
  const gain = Math.pow(2, (a.exposure ?? 0) / 50)
  const lift = (a.brightness ?? 0) * 1.28
  const c = (a.contrast ?? 0) * 2.55
  const contrast = (259 * (c + 255)) / (255 * (259 - c))
  const warm = (a.warmth ?? 0) * 0.3
  let m = IDENTITY
  if (a.saturation) m = multiply(m, saturationMatrix(1 + a.saturation / 100))
  if (a.hue) m = multiply(hueMatrix(a.hue), m)
  const plainMatrix = m === IDENTITY

  const out = cloneRaster(img)
  const d = out.data
  for (let i = 0; i < d.length; i += 4) {
    let r = d[i] * gain + lift
    let g = d[i + 1] * gain + lift
    let b = d[i + 2] * gain + lift
    r = contrast * (r - 128) + 128 + warm
    g = contrast * (g - 128) + 128
    b = contrast * (b - 128) + 128 - warm
    if (!plainMatrix) {
      const nr = m[0] * r + m[1] * g + m[2] * b
      const ng = m[3] * r + m[4] * g + m[5] * b
      const nb = m[6] * r + m[7] * g + m[8] * b
      r = nr
      g = ng
      b = nb
    }
    d[i] = r
    d[i + 1] = g
    d[i + 2] = b
  }
  return out
}

/* ----------------------------------------------------------------- filters */

export type FilterName =
  'grayscale' | 'sepia' | 'invert' | 'vintage' | 'cool' | 'warm' | 'contrast' | 'duotone'

export interface FilterParams {
  filter: FilterName
  /** 0…1, how far from the original toward the full effect */
  strength?: number
  /** duotone only: the colours for shadows and highlights */
  dark?: string
  light?: string
}

function filtered(img: Raster, p: FilterParams): Raster {
  switch (p.filter) {
    case 'cool':
      return adjust(img, { warmth: -45, saturation: -5 })
    case 'warm':
      return adjust(img, { warmth: 45, saturation: 5 })
    case 'contrast':
      return adjust(img, { contrast: 45, saturation: 15 })
    case 'vintage': {
      const toned = filtered(img, { filter: 'sepia' })
      return adjust(blend(img, toned, 0.55), { contrast: -12, brightness: 6, saturation: -20 })
    }
    default:
      break
  }
  const out = cloneRaster(img)
  const d = out.data
  const dark = parseHex(p.dark ?? '#1b1f3b')
  const light = parseHex(p.light ?? '#f2c14e')
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i]
    const g = d[i + 1]
    const b = d[i + 2]
    if (p.filter === 'grayscale') {
      d[i] = d[i + 1] = d[i + 2] = luma(r, g, b)
    } else if (p.filter === 'invert') {
      d[i] = 255 - r
      d[i + 1] = 255 - g
      d[i + 2] = 255 - b
    } else if (p.filter === 'sepia') {
      d[i] = 0.393 * r + 0.769 * g + 0.189 * b
      d[i + 1] = 0.349 * r + 0.686 * g + 0.168 * b
      d[i + 2] = 0.272 * r + 0.534 * g + 0.131 * b
    } else {
      const t = luma(r, g, b) / 255
      d[i] = dark[0] + (light[0] - dark[0]) * t
      d[i + 1] = dark[1] + (light[1] - dark[1]) * t
      d[i + 2] = dark[2] + (light[2] - dark[2]) * t
    }
  }
  return out
}

/** Mix two same-sized pictures' colour; alpha comes from `a`. */
export function blend(a: Raster, b: Raster, t: number): Raster {
  const out = cloneRaster(a)
  const d = out.data
  for (let i = 0; i < d.length; i += 4) {
    d[i] = a.data[i] + (b.data[i] - a.data[i]) * t
    d[i + 1] = a.data[i + 1] + (b.data[i + 1] - a.data[i + 1]) * t
    d[i + 2] = a.data[i + 2] + (b.data[i + 2] - a.data[i + 2]) * t
  }
  return out
}

export function applyFilter(img: Raster, p: FilterParams): Raster {
  const strength = Math.min(1, Math.max(0, p.strength ?? 1))
  const full = filtered(img, p)
  return strength === 1 ? full : blend(img, full, strength)
}

/* -------------------------------------------------------------------- blur */

/** Widths of three box blurs whose result is close to a Gaussian of this sigma. */
export function boxesForGauss(sigma: number, n = 3): number[] {
  const ideal = Math.sqrt((12 * sigma * sigma) / n + 1)
  let wl = Math.floor(ideal)
  if (wl % 2 === 0) wl--
  const wu = wl + 2
  const m = Math.round((12 * sigma * sigma - n * wl * wl - 4 * n * wl - 3 * n) / (-4 * wl - 4))
  return Array.from({ length: n }, (_, i) => (i < m ? wl : wu))
}

/** Running-sum box blur along rows (horizontal) or columns, edges clamped. */
function boxPass(
  src: Float32Array,
  dst: Float32Array,
  w: number,
  h: number,
  r: number,
  horizontal: boolean,
) {
  const lines = horizontal ? h : w
  const len = horizontal ? w : h
  const step = horizontal ? 4 : w * 4
  const span = r + r + 1
  for (let line = 0; line < lines; line++) {
    const base = horizontal ? line * w * 4 : line * 4
    for (let ch = 0; ch < 4; ch++) {
      const at = (k: number) => src[base + Math.min(len - 1, Math.max(0, k)) * step + ch]
      let sum = 0
      for (let k = -r; k <= r; k++) sum += at(k)
      for (let k = 0; k < len; k++) {
        dst[base + k * step + ch] = sum / span
        sum += at(k + r + 1) - at(k - r)
      }
    }
  }
}

/**
 * Gaussian blur, approximated by three box blurs, which keeps the cost the
 * same at radius 2 and radius 200. Colours are premultiplied by alpha while
 * blurring so transparent edges do not bleed dark fringes.
 */
export function gaussianBlur(img: Raster, sigma: number): Raster {
  const { width: w, height: h } = img
  if (sigma <= 0 || w === 0 || h === 0) return cloneRaster(img)
  const a = new Float32Array(img.data.length)
  for (let i = 0; i < a.length; i += 4) {
    const alpha = img.data[i + 3] / 255
    a[i] = img.data[i] * alpha
    a[i + 1] = img.data[i + 1] * alpha
    a[i + 2] = img.data[i + 2] * alpha
    a[i + 3] = img.data[i + 3]
  }
  const b = new Float32Array(a.length)
  for (const size of boxesForGauss(sigma)) {
    const r = (size - 1) / 2
    boxPass(a, b, w, h, r, true)
    boxPass(b, a, w, h, r, false)
  }
  const out = createRaster(w, h)
  for (let i = 0; i < a.length; i += 4) {
    const alpha = a[i + 3]
    const k = alpha > 0 ? 255 / alpha : 0
    out.data[i] = a[i] * k
    out.data[i + 1] = a[i + 1] * k
    out.data[i + 2] = a[i + 2] * k
    out.data[i + 3] = alpha
  }
  return out
}

export interface UnsharpParams {
  /** 0…5, 1 doubles the edge contrast */
  amount: number
  /** blur sigma in pixels */
  radius: number
  /** 0…255, differences smaller than this are left alone (keeps skin and sky smooth) */
  threshold?: number
}

export function unsharp(img: Raster, p: UnsharpParams): Raster {
  const blurred = gaussianBlur(img, p.radius)
  const out = cloneRaster(img)
  const d = out.data
  const threshold = p.threshold ?? 0
  for (let i = 0; i < d.length; i += 4) {
    for (let c = 0; c < 3; c++) {
      const diff = img.data[i + c] - blurred.data[i + c]
      if (Math.abs(diff) >= threshold) d[i + c] = img.data[i + c] + diff * p.amount
    }
  }
  return out
}

/* ---------------------------------------------------------------- regions */

export function clampRect(r: Rect, w: number, h: number): Rect {
  const x = Math.max(0, Math.min(w, Math.round(r.x)))
  const y = Math.max(0, Math.min(h, Math.round(r.y)))
  return {
    x,
    y,
    width: Math.max(0, Math.min(w, Math.round(r.x + r.width)) - x),
    height: Math.max(0, Math.min(h, Math.round(r.y + r.height)) - y),
  }
}

export function cropRaster(img: Raster, rect: Rect): Raster {
  const r = clampRect(rect, img.width, img.height)
  const out = createRaster(r.width, r.height)
  for (let y = 0; y < r.height; y++) {
    const from = ((r.y + y) * img.width + r.x) * 4
    out.data.set(img.data.subarray(from, from + r.width * 4), y * r.width * 4)
  }
  return out
}

/** Copy `part` into `img` (in place) with its top-left at x, y; no blending. */
export function pasteRaster(img: Raster, part: Raster, x: number, y: number): Raster {
  for (let row = 0; row < part.height; row++) {
    const ty = y + row
    if (ty < 0 || ty >= img.height) continue
    const x0 = Math.max(0, x)
    const x1 = Math.min(img.width, x + part.width)
    if (x1 <= x0) continue
    const from = (row * part.width + (x0 - x)) * 4
    img.data.set(part.data.subarray(from, from + (x1 - x0) * 4), (ty * img.width + x0) * 4)
  }
  return img
}

/** Block averages; alpha-weighted so transparent pixels do not darken a block. */
export function pixelate(img: Raster, block: number): Raster {
  const size = Math.max(1, Math.round(block))
  const out = cloneRaster(img)
  const { width: w, height: h } = img
  const d = img.data
  for (let by = 0; by < h; by += size) {
    for (let bx = 0; bx < w; bx += size) {
      const ye = Math.min(h, by + size)
      const xe = Math.min(w, bx + size)
      let r = 0
      let g = 0
      let b = 0
      let a = 0
      let n = 0
      for (let y = by; y < ye; y++)
        for (let x = bx; x < xe; x++) {
          const i = (y * w + x) * 4
          const al = d[i + 3]
          r += d[i] * al
          g += d[i + 1] * al
          b += d[i + 2] * al
          a += al
          n++
        }
      const k = a > 0 ? 1 / a : 0
      const avg = [r * k, g * k, b * k, a / n]
      for (let y = by; y < ye; y++) for (let x = bx; x < xe; x++) out.data.set(avg, (y * w + x) * 4)
    }
  }
  return out
}

export function fillRect(img: Raster, rect: Rect, colour: Rgba): Raster {
  const out = cloneRaster(img)
  const r = clampRect(rect, img.width, img.height)
  for (let y = r.y; y < r.y + r.height; y++)
    for (let x = r.x; x < r.x + r.width; x++) out.data.set(colour, (y * img.width + x) * 4)
  return out
}

/** Run `fn` on one rectangle of the picture and put the result back. */
export function inRegion(img: Raster, rect: Rect, fn: (part: Raster) => Raster): Raster {
  const r = clampRect(rect, img.width, img.height)
  if (!r.width || !r.height) return cloneRaster(img)
  return pasteRaster(cloneRaster(img), fn(cropRaster(img, r)), r.x, r.y)
}

/* -------------------------------------------------------------- colour key */

export interface ColorKeyParams {
  colour: string
  /** 0…100: colours this close to the key turn fully transparent */
  tolerance: number
  /** 0…100: a further band that fades from transparent back to solid */
  softness?: number
}

const MAX_DISTANCE = Math.sqrt(3 * 255 * 255)

export function colorKey(img: Raster, p: ColorKeyParams): Raster {
  const [kr, kg, kb] = parseHex(p.colour)
  const hard = (p.tolerance / 100) * MAX_DISTANCE
  const soft = ((p.softness ?? 0) / 100) * MAX_DISTANCE
  const out = cloneRaster(img)
  const d = out.data
  for (let i = 0; i < d.length; i += 4) {
    const dist = Math.hypot(d[i] - kr, d[i + 1] - kg, d[i + 2] - kb)
    if (dist <= hard) d[i + 3] = 0
    else if (soft > 0 && dist < hard + soft) d[i + 3] = d[i + 3] * ((dist - hard) / soft)
  }
  return out
}

/** The most common colour among the four corners, a good guess for a flat background. */
export function cornerColour(img: Raster): string {
  const { width: w, height: h, data: d } = img
  const picks = [0, w - 1, (h - 1) * w, h * w - 1].map((p) =>
    toHex([d[p * 4], d[p * 4 + 1], d[p * 4 + 2]]),
  )
  const counts = new Map<string, number>()
  for (const c of picks) counts.set(c, (counts.get(c) ?? 0) + 1)
  return [...counts.entries()].sort((a, b) => b[1] - a[1])[0][0]
}

/* ----------------------------------------------------------------- palette */

export interface Swatch {
  hex: string
  rgb: [number, number, number]
  /** share of the sampled pixels, 0…1 */
  share: number
}

/**
 * Dominant colours by median cut: the box of colours is split along its
 * longest side (at the mean) until there are `count` boxes, and each box's
 * average is one swatch. At most ~100k pixels are sampled, evenly spread.
 */
export function medianCut(img: Raster, count: number): Swatch[] {
  const total = img.width * img.height
  const stride = Math.max(1, Math.floor(total / 100_000))
  const pixels: [number, number, number][] = []
  for (let p = 0; p < total; p += stride) {
    const i = p * 4
    if (img.data[i + 3] < 128) continue
    pixels.push([img.data[i], img.data[i + 1], img.data[i + 2]])
  }
  if (!pixels.length) return []

  let boxes = [pixels]
  while (boxes.length < count) {
    let pick = -1
    let widest = 0
    let channel = 0
    boxes.forEach((box, i) => {
      if (box.length < 2) return
      for (let c = 0; c < 3; c++) {
        let lo = 255
        let hi = 0
        for (const px of box) {
          if (px[c] < lo) lo = px[c]
          if (px[c] > hi) hi = px[c]
        }
        if (hi - lo > widest) {
          widest = hi - lo
          pick = i
          channel = c
        }
      }
    })
    if (pick < 0) break
    const box = boxes[pick].sort((a, b) => a[channel] - b[channel])
    // split at the channel's mean rather than the middle pixel, so a picture
    // that is 70% red and 30% blue gives red and blue, not red and purple
    let sum = 0
    for (const p of box) sum += p[channel]
    const mean = sum / box.length
    let mid = box.findIndex((p) => p[channel] > mean)
    if (mid <= 0) mid = box.length >> 1
    boxes = [...boxes.slice(0, pick), box.slice(0, mid), box.slice(mid), ...boxes.slice(pick + 1)]
  }

  return boxes
    .map((box) => {
      const sum = [0, 0, 0]
      for (const px of box) for (let c = 0; c < 3; c++) sum[c] += px[c]
      const rgb = sum.map((s) => Math.round(s / box.length)) as [number, number, number]
      return { hex: toHex(rgb), rgb, share: box.length / pixels.length }
    })
    .sort((a, b) => b.share - a.share)
}

/* -------------------------------------------------------------------- diff */

export class SizeMismatchError extends Error {
  constructor() {
    super('The two pictures need the same width and height to compare pixel by pixel')
    this.name = 'SizeMismatchError'
  }
}

export interface DiffResult {
  /** the first picture, faded, with changed pixels painted in the highlight colour */
  image: Raster
  changed: number
  ratio: number
}

/** Pixels whose largest channel difference exceeds `threshold` (0–255) count as changed. */
export function diff(a: Raster, b: Raster, threshold = 0, highlight = '#ff2d55'): DiffResult {
  if (a.width !== b.width || a.height !== b.height) throw new SizeMismatchError()
  const [hr, hg, hb] = parseHex(highlight)
  const image = createRaster(a.width, a.height)
  const d = image.data
  let changed = 0
  for (let i = 0; i < d.length; i += 4) {
    let most = 0
    for (let c = 0; c < 4; c++) most = Math.max(most, Math.abs(a.data[i + c] - b.data[i + c]))
    if (most > threshold) {
      changed++
      d[i] = hr
      d[i + 1] = hg
      d[i + 2] = hb
    } else {
      // a pale copy of the original so the changes stand out
      const l = luma(a.data[i], a.data[i + 1], a.data[i + 2])
      d[i] = d[i + 1] = d[i + 2] = 255 - (255 - l) * 0.25
    }
    d[i + 3] = 255
  }
  const pixels = a.width * a.height
  return { image, changed, ratio: pixels ? changed / pixels : 0 }
}

/* ------------------------------------------------------------------ rotate */

/**
 * The largest upright rectangle that fits inside a w×h picture turned by
 * `degrees`, centred, so straightening leaves no empty corners.
 */
export function innerCropFor(
  w: number,
  h: number,
  degrees: number,
): { width: number; height: number } {
  if (w <= 0 || h <= 0) return { width: 0, height: 0 }
  const a = Math.abs((degrees * Math.PI) / 180) % Math.PI
  const angle = a > Math.PI / 2 ? Math.PI - a : a
  const sin = Math.sin(angle)
  const cos = Math.cos(angle)
  const long = Math.max(w, h)
  const short = Math.min(w, h)
  let width: number
  let height: number
  if (short <= 2 * sin * cos * long || Math.abs(sin - cos) < 1e-10) {
    // the crop touches the long sides only: a half-constrained case
    const x = 0.5 * short
    ;[width, height] = w >= h ? [x / sin, x / cos] : [x / cos, x / sin]
  } else {
    const cos2 = cos * cos - sin * sin
    width = (w * cos - h * sin) / cos2
    height = (h * cos - w * sin) / cos2
  }
  return { width: Math.floor(width), height: Math.floor(height) }
}

export interface RotateParams {
  degrees: number
  /** trim to the inner rectangle; otherwise grow the canvas to fit the corners */
  crop?: boolean
  /** colour for the uncovered corners when not cropping; transparent by default */
  background?: string
}

function sample(img: Raster, x: number, y: number, out: Float64Array) {
  const { width: w, height: h, data: d } = img
  const x0 = Math.floor(x)
  const y0 = Math.floor(y)
  const fx = x - x0
  const fy = y - y0
  out.fill(0)
  let weight = 0
  for (let j = 0; j < 2; j++)
    for (let i = 0; i < 2; i++) {
      const px = x0 + i
      const py = y0 + j
      if (px < 0 || py < 0 || px >= w || py >= h) continue
      const wgt = (i ? fx : 1 - fx) * (j ? fy : 1 - fy)
      const k = (py * w + px) * 4
      const al = d[k + 3] * wgt
      out[0] += d[k] * al
      out[1] += d[k + 1] * al
      out[2] += d[k + 2] * al
      out[3] += al
      weight += wgt
    }
  return weight
}

/** Turn by any angle (clockwise for positive degrees), bilinear sampling. */
export function rotateArbitrary(img: Raster, p: RotateParams): Raster {
  const rad = (p.degrees * Math.PI) / 180
  const cos = Math.cos(rad)
  const sin = Math.sin(rad)
  const { width: w, height: h } = img
  let ow: number
  let oh: number
  if (p.crop) {
    ;({ width: ow, height: oh } = innerCropFor(w, h, p.degrees))
  } else {
    // the small allowance stops cos(90°) = 6e-17 adding a whole extra pixel
    ow = Math.ceil(Math.abs(w * cos) + Math.abs(h * sin) - 1e-6)
    oh = Math.ceil(Math.abs(w * sin) + Math.abs(h * cos) - 1e-6)
  }
  ow = Math.max(1, ow)
  oh = Math.max(1, oh)
  const bg = p.background ? parseHex(p.background) : ([0, 0, 0, 0] as Rgba)
  const out = createRaster(ow, oh)
  const acc = new Float64Array(4)
  const cx = w / 2
  const cy = h / 2
  for (let y = 0; y < oh; y++) {
    for (let x = 0; x < ow; x++) {
      // map the output pixel centre back into the source
      const dx = x + 0.5 - ow / 2
      const dy = y + 0.5 - oh / 2
      const sx = cos * dx + sin * dy + cx - 0.5
      const sy = -sin * dx + cos * dy + cy - 0.5
      const coverage = sample(img, sx, sy, acc)
      const i = (y * ow + x) * 4
      const alpha = acc[3]
      // what the source does not cover is filled with the background
      const bgA = bg[3] * (1 - coverage)
      const outA = alpha + bgA
      if (outA <= 0) continue
      out.data[i] = (acc[0] + bg[0] * bgA) / outA
      out.data[i + 1] = (acc[1] + bg[1] * bgA) / outA
      out.data[i + 2] = (acc[2] + bg[2] * bgA) / outA
      out.data[i + 3] = outA
    }
  }
  return out
}
