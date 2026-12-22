import type { Adjustments, FilterName, Raster, Rect } from './pixels'
import type { Step, StepFn } from './steps'

/**
 * Steps owned by the Adjust tools (adjust, filters, sharpen, blur, pixelate,
 * redact). The core steps in steps.ts already cover most of them; add any
 * extra named step here and it is available in the worker too.
 *
 * The rest of this file turns what the controls hold into those steps, kept
 * apart from the screens so the maths can be tested on its own.
 */
export const adjustSteps: Record<string, StepFn> = {}

/* ------------------------------------------------------------------ adjust */

export type AdjustKey = keyof Required<Adjustments>

export const ADJUST_KEYS: AdjustKey[] = [
  'brightness',
  'contrast',
  'saturation',
  'exposure',
  'warmth',
  'hue',
]

export type AdjustValues = Record<AdjustKey, number>

export const NEUTRAL: AdjustValues = {
  brightness: 0,
  contrast: 0,
  saturation: 0,
  exposure: 0,
  warmth: 0,
  hue: 0,
}

export function isNeutral(values: AdjustValues): boolean {
  return ADJUST_KEYS.every((key) => !values[key])
}

/** Only the sliders that moved go into the step; none moved means no step at all. */
export function adjustmentSteps(values: AdjustValues): Step[] {
  const params: Adjustments = {}
  for (const key of ADJUST_KEYS) if (values[key]) params[key] = values[key]
  return Object.keys(params).length ? [{ op: 'adjust', params }] : []
}

/* ----------------------------------------------------------------- filters */

export interface Preset {
  id: FilterName
  label: string
}

export const PRESETS: Preset[] = [
  { id: 'grayscale', label: 'Black & white' },
  { id: 'sepia', label: 'Sepia' },
  { id: 'invert', label: 'Invert' },
  { id: 'vintage', label: 'Vintage' },
  { id: 'cool', label: 'Cool' },
  { id: 'warm', label: 'Warm' },
  { id: 'contrast', label: 'High contrast' },
  { id: 'duotone', label: 'Duotone' },
]

export interface FilterChoice {
  filter: FilterName
  /** 0…100, as the slider holds it */
  strength: number
  dark?: string
  light?: string
}

export function filterSteps({ filter, strength, dark, light }: FilterChoice): Step[] {
  const s = Math.min(100, Math.max(0, strength)) / 100
  if (s === 0) return []
  return [
    {
      op: 'filter',
      params: filter === 'duotone' ? { filter, strength: s, dark, light } : { filter, strength: s },
    },
  ]
}

/* ----------------------------------------------------- lengths and sliders */

/**
 * Sliders run 0…100; the length they stand for grows with the square, so the
 * small values that matter most get most of the travel.
 */
export function sliderToFraction(value: number, max: number): number {
  const t = Math.min(100, Math.max(0, value)) / 100
  return max * t * t
}

export function fractionToSlider(fraction: number, max: number): number {
  if (max <= 0) return 0
  return Math.min(100, Math.max(0, Math.sqrt(Math.max(0, fraction) / max) * 100))
}

/** A length in step units (fraction of the longer side) as real pixels of a picture this size. */
export function fractionToPx(fraction: number, width: number, height: number): number {
  return fraction * Math.max(width, height)
}

/** Pixels for the readout: whole numbers from 10 up, one decimal below. */
export function formatPx(px: number): string {
  return `${px >= 10 ? Math.round(px) : Math.round(px * 10) / 10} px`
}

/** Strongest blur on offer, as a sigma: 5% of the longer side, 200 px on a 4000 px photo. */
export const BLUR_MAX = 0.05
/** Biggest pixel block on offer: a tenth of the longer side. */
export const BLOCK_MAX = 0.1
/** Widest sharpening radius on offer: 12 px on a 4000 px photo. */
export const SHARPEN_RADIUS_MAX = 0.003

export function blurSteps(fraction: number): Step[] {
  return fraction > 0 ? [{ op: 'blur', params: { radius: fraction } }] : []
}

export function pixelateSteps(fraction: number): Step[] {
  return fraction > 0 ? [{ op: 'pixelate', params: { block: fraction } }] : []
}

export interface SharpenChoice {
  /** 0…500 percent */
  amount: number
  /** fraction of the longer side */
  radius: number
  /** 0…255 */
  threshold: number
}

export function sharpenSteps({ amount, radius, threshold }: SharpenChoice): Step[] {
  if (amount <= 0) return []
  return [
    {
      op: 'sharpen',
      params: { amount: amount / 100, radius, threshold: Math.max(0, Math.round(threshold)) },
    },
  ]
}

/** The middle `side` × `side` pixels of a picture (less if it is smaller), for the 1:1 view. */
export function centreRect(width: number, height: number, side: number): Rect {
  const w = Math.min(width, side)
  const h = Math.min(height, side)
  return {
    x: Math.floor((width - w) / 2),
    y: Math.floor((height - h) / 2),
    width: w,
    height: h,
  }
}

/* ------------------------------------------------------------------ redact */

export type RedactMode = 'fill' | 'pixelate' | 'blur'

/** Boxes smaller than this (as a share of either side) are treated as a stray click. */
export const MIN_BOX = 0.005

const unit = (n: number) => Math.min(1, Math.max(0, n))

/** Two corners in any order (fractions, possibly dragged outside) to a box inside the picture. */
export function boxFromPoints(
  a: { x: number; y: number },
  b: { x: number; y: number },
): Rect | null {
  const x0 = unit(Math.min(a.x, b.x))
  const y0 = unit(Math.min(a.y, b.y))
  const x1 = unit(Math.max(a.x, b.x))
  const y1 = unit(Math.max(a.y, b.y))
  if (x1 - x0 < MIN_BOX || y1 - y0 < MIN_BOX) return null
  return { x: x0, y: y0, width: x1 - x0, height: y1 - y0 }
}

/** Pixelate block and blur sigma for redaction: heavy, so a face is past recognising. */
export const REDACT_BLOCK = 0.03
export const REDACT_BLUR = 0.02

export function redactSteps(boxes: Rect[], mode: RedactMode, colour = '#000000'): Step[] {
  return boxes.map((rect) =>
    mode === 'fill'
      ? { op: 'fill', params: { rect, colour } }
      : {
          op: 'region',
          params: {
            rect,
            steps:
              mode === 'pixelate'
                ? [{ op: 'pixelate', params: { block: REDACT_BLOCK } }]
                : // blurred twice over: one pass still lets large letters show through
                  [
                    { op: 'blur', params: { radius: REDACT_BLUR } },
                    { op: 'blur', params: { radius: REDACT_BLUR } },
                  ],
          },
        },
  )
}

/* -------------------------------------------------------------- thumbnails */

/** Box-average a picture down so its longer side is at most `side`, for preset swatches. */
export function shrinkRaster(img: Raster, side: number): Raster {
  const long = Math.max(img.width, img.height)
  if (long <= side) return img
  const k = side / long
  const width = Math.max(1, Math.round(img.width * k))
  const height = Math.max(1, Math.round(img.height * k))
  const data = new Uint8ClampedArray(width * height * 4)
  for (let y = 0; y < height; y++) {
    const sy0 = Math.floor((y * img.height) / height)
    const sy1 = Math.max(sy0 + 1, Math.floor(((y + 1) * img.height) / height))
    for (let x = 0; x < width; x++) {
      const sx0 = Math.floor((x * img.width) / width)
      const sx1 = Math.max(sx0 + 1, Math.floor(((x + 1) * img.width) / width))
      const sum = [0, 0, 0, 0]
      for (let sy = sy0; sy < sy1; sy++)
        for (let sx = sx0; sx < sx1; sx++) {
          const i = (sy * img.width + sx) * 4
          sum[0] += img.data[i]
          sum[1] += img.data[i + 1]
          sum[2] += img.data[i + 2]
          sum[3] += img.data[i + 3]
        }
      const n = (sy1 - sy0) * (sx1 - sx0)
      data.set(
        sum.map((v) => v / n),
        (y * width + x) * 4,
      )
    }
  }
  return { data, width, height }
}
