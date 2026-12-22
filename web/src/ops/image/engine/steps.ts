import { adjustSteps } from './adjustOps'
import { editSteps } from './editOps'
import {
  adjust,
  applyFilter,
  colorKey,
  fillRect,
  gaussianBlur,
  inRegion,
  parseHex,
  pixelate,
  rotateArbitrary,
  unsharp,
  type Adjustments,
  type ColorKeyParams,
  type FilterParams,
  type Raster,
  type Rect,
} from './pixels'

/**
 * Named edits that can be sent to a worker as plain data.
 *
 * Units, so one list of steps means the same thing on an 800 px preview and on
 * the 6000 px original:
 * - lengths (blur radius, block size, border width…) are fractions of the
 *   picture's longer side, e.g. 0.01 is 40 px on a 4000 px photo
 * - rectangles are fractions of the width and height, 0…1, like CropBox
 */
export interface Step {
  op: string
  params?: unknown
}

export type StepFn = (img: Raster, params: never) => Raster

/** Fraction of the longer side to whole pixels, never below `min`. */
export function px(img: Raster, fraction: number, min = 0): number {
  return Math.max(min, fraction * Math.max(img.width, img.height))
}

/** Fractional rectangle to pixels. */
export function toPixels(img: Raster, r: Rect): Rect {
  return {
    x: r.x * img.width,
    y: r.y * img.height,
    width: r.width * img.width,
    height: r.height * img.height,
  }
}

export interface RegionParams {
  rect: Rect
  steps: Step[]
}

export const coreSteps = {
  adjust: (img: Raster, p: Adjustments) => adjust(img, p),
  filter: (img: Raster, p: FilterParams) => applyFilter(img, p),
  blur: (img: Raster, p: { radius: number }) => gaussianBlur(img, px(img, p.radius)),
  sharpen: (img: Raster, p: { amount: number; radius: number; threshold?: number }) =>
    unsharp(img, { amount: p.amount, radius: px(img, p.radius, 0.5), threshold: p.threshold }),
  pixelate: (img: Raster, p: { block: number }) => pixelate(img, px(img, p.block, 1)),
  fill: (img: Raster, p: { rect: Rect; colour: string }) =>
    fillRect(img, toPixels(img, p.rect), parseHex(p.colour)),
  /** run nested steps inside one rectangle; lengths inside still go by the whole picture */
  region: (img: Raster, p: RegionParams) => {
    const scale = Math.max(img.width, img.height)
    return inRegion(img, toPixels(img, p.rect), (part) => {
      // the part is smaller than the picture, so rescale lengths to keep them in whole-picture units
      const k = scale / Math.max(1, Math.max(part.width, part.height))
      return applySteps(part, p.steps, k)
    })
  },
  colorKey: (img: Raster, p: ColorKeyParams) => colorKey(img, p),
  rotate: (img: Raster, p: { degrees: number; crop?: boolean; background?: string }) =>
    rotateArbitrary(img, p),
} satisfies Record<string, StepFn>

const registry: Record<string, StepFn> = { ...coreSteps, ...adjustSteps, ...editSteps }

/** Scale every length-like number in a step's params by `k` (used for regions). */
const LENGTH_KEYS = new Set(['radius', 'block'])

function scaled(params: unknown, k: number): unknown {
  if (k === 1 || !params || typeof params !== 'object') return params
  const out: Record<string, unknown> = { ...(params as Record<string, unknown>) }
  for (const key of LENGTH_KEYS)
    if (typeof out[key] === 'number') out[key] = (out[key] as number) * k
  return out
}

export class UnknownStepError extends Error {}

export function applySteps(img: Raster, steps: Step[], lengthScale = 1): Raster {
  let out = img
  for (const step of steps) {
    const fn = registry[step.op] as ((i: Raster, p: unknown) => Raster) | undefined
    if (!fn) throw new UnknownStepError(`Unknown image step "${step.op}"`)
    out = fn(out, scaled(step.params, lengthScale))
  }
  return out
}
