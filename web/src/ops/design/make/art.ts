import type { Raster } from '../../image/engine/pixels'

export type ArtSigns = 'letters' | 'blocks' | 'dots' | 'own'

export interface ArtOptions {
  signs: ArtSigns
  /** from empty to full, for signs of your own */
  own: string
  /** signs in a line */
  width: number
  /** light signs on a dark page, as in a terminal */
  dark: boolean
  /** percent more or less contrast */
  contrast: number
}

const RAMPS: Record<Exclude<ArtSigns, 'dots' | 'own'>, string> = {
  letters: ' .:-=+*#%@',
  blocks: ' ░▒▓█',
}
/** A sign is about twice as high as it is wide. */
const TALL = 2

/** How much ink each point of a smaller picture needs, from 0 to 1. */
function shrink(
  { data, width, height }: Raster,
  columns: number,
  rows: number,
  dark: boolean,
  contrast: number,
): Float32Array {
  const out = new Float32Array(columns * rows)
  const stretch = (100 + contrast) / 100
  for (let row = 0; row < rows; row++) {
    const top = Math.floor((row * height) / rows)
    const bottom = Math.max(top + 1, Math.floor(((row + 1) * height) / rows))
    for (let column = 0; column < columns; column++) {
      const left = Math.floor((column * width) / columns)
      const right = Math.max(left + 1, Math.floor(((column + 1) * width) / columns))
      let sum = 0
      for (let y = top; y < bottom; y++) {
        for (let x = left; x < right; x++) {
          const i = (y * width + x) * 4
          const light = (0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2]) / 255
          const alpha = data[i + 3] / 255
          // what is see-through is page, so it gets no ink either way
          sum += alpha * (dark ? light : 1 - light)
        }
      }
      const ink = sum / ((bottom - top) * (right - left))
      out[row * columns + column] = Math.min(1, Math.max(0, (ink - 0.5) * stretch + 0.5))
    }
  }
  return out
}

/** The eight points of a Braille sign, in the order its code counts them. */
const POINTS = [
  [0, 0],
  [0, 1],
  [0, 2],
  [1, 0],
  [1, 1],
  [1, 2],
  [0, 3],
  [1, 3],
]

export function pictureToText(raster: Raster, options: ArtOptions): string {
  const { signs, width: columns, dark, contrast } = options
  const rows = Math.max(1, Math.round((raster.height / raster.width) * (columns / TALL)))
  const lines: string[] = []
  if (signs === 'dots') {
    const [wide, high] = [columns * 2, rows * 4]
    const ink = shrink(raster, wide, high, dark, contrast)
    // what a point cannot show is passed on to its neighbours, by Floyd and Steinberg
    const on = new Uint8Array(ink.length)
    for (let y = 0; y < high; y++) {
      for (let x = 0; x < wide; x++) {
        const i = y * wide + x
        const full = ink[i] >= 0.5
        on[i] = Number(full)
        const left = ink[i] - Number(full)
        const pass = (dx: number, dy: number, share: number) => {
          if (x + dx >= 0 && x + dx < wide && y + dy < high) ink[i + dx + dy * wide] += left * share
        }
        pass(1, 0, 7 / 16)
        pass(-1, 1, 3 / 16)
        pass(0, 1, 5 / 16)
        pass(1, 1, 1 / 16)
      }
    }
    for (let row = 0; row < rows; row++) {
      let line = ''
      for (let column = 0; column < columns; column++) {
        let code = 0
        POINTS.forEach(([dx, dy], bit) => {
          if (on[(row * 4 + dy) * wide + column * 2 + dx]) code |= 1 << bit
        })
        line += String.fromCharCode(0x2800 + code)
      }
      lines.push(line.replace(/\u2800+$/, ''))
    }
  } else {
    const ramp = [...(signs === 'own' ? options.own : RAMPS[signs])]
    if (ramp.length < 2) throw new Error('Type at least two signs, from empty to full')
    const ink = shrink(raster, columns, rows, dark, contrast)
    for (let row = 0; row < rows; row++) {
      let line = ''
      for (let column = 0; column < columns; column++) {
        line +=
          ramp[Math.min(ramp.length - 1, Math.floor(ink[row * columns + column] * ramp.length))]
      }
      lines.push(line.trimEnd())
    }
  }
  while (lines.length && !lines[0].trim()) lines.shift()
  while (lines.length && !lines.at(-1)!.trim()) lines.pop()
  return lines.length ? `${lines.join('\n')}\n` : ''
}
