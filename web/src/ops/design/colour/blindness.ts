import type { Raster } from '../../image/engine/pixels'
import { distance, fromLinear, hexOf, readColour, toLinear, type Rgb } from './space'

export type Sight = 'protan' | 'deutan' | 'tritan' | 'grey'

export const SIGHTS: { value: Sight; label: string; about: string }[] = [
  { value: 'deutan', label: 'No green', about: 'Deuteranopia: about 1 man in 100' },
  { value: 'protan', label: 'No red', about: 'Protanopia: about 1 man in 100' },
  { value: 'tritan', label: 'No blue', about: 'Tritanopia: about 1 person in 10,000' },
  { value: 'grey', label: 'No colour', about: 'Achromatopsia: about 1 person in 30,000' },
]

/** Machado, Oliveira and Fernandes, 2009, at full strength; for light and not for screen values. */
const TURNS: Record<Sight, number[]> = {
  protan: [
    0.152286, 1.052583, -0.204868, 0.114503, 0.786281, 0.099216, -0.003882, -0.048116, 1.051998,
  ],
  deutan: [
    0.367322, 0.860646, -0.227968, 0.280085, 0.672501, 0.047413, -0.01182, 0.04294, 0.968881,
  ],
  tritan: [
    1.255528, -0.076749, -0.178779, -0.078411, 0.930809, 0.147602, 0.004733, 0.691367, 0.3039,
  ],
  grey: [0.2126, 0.7152, 0.0722, 0.2126, 0.7152, 0.0722, 0.2126, 0.7152, 0.0722],
}

const LIGHT = Float32Array.from({ length: 256 }, (_, i) => toLinear(i))
/** Fine enough that no screen value is missed. */
const SCREEN = Uint8ClampedArray.from({ length: 4097 }, (_, i) => Math.round(fromLinear(i / 4096)))
const back = (v: number) => SCREEN[v <= 0 ? 0 : v >= 1 ? 4096 : Math.round(v * 4096)]

export function seenAs(rgb: Rgb, sight: Sight): Rgb {
  const [r, g, b] = rgb.map(toLinear)
  const t = TURNS[sight]
  const row = (i: number) => t[i] * r + t[i + 1] * g + t[i + 2] * b
  return [row(0), row(3), row(6)].map((v) => fromLinear(Math.min(1, Math.max(0, v)))) as Rgb
}

export function pictureAs({ data, width, height }: Raster, sight: Sight): Raster {
  const [a, b, c, d, e, f, g, h, i] = TURNS[sight]
  const out = new Uint8ClampedArray(data.length)
  for (let p = 0; p < data.length; p += 4) {
    const red = LIGHT[data[p]]
    const green = LIGHT[data[p + 1]]
    const blue = LIGHT[data[p + 2]]
    out[p] = back(a * red + b * green + c * blue)
    out[p + 1] = back(d * red + e * green + f * blue)
    out[p + 2] = back(g * red + h * green + i * blue)
    out[p + 3] = data[p + 3]
  }
  return { data: out, width, height }
}

/** Two colours nearer than this are easily taken for each other in a chart. */
const CLOSE = 7

export interface Mixup {
  one: string
  other: string
  /** nothing when they are alike to everybody */
  sight?: Sight
}

/** Pairs that are easy to tell apart for most people, and not for some. */
export function mixups(colours: string[]): Mixup[] {
  const out: Mixup[] = []
  const all = colours.map((hex) => ({ hex, rgb: readColour(hex)!.rgb }))
  all.forEach((a, i) => {
    for (const b of all.slice(i + 1)) {
      if (distance(a.rgb, b.rgb) < CLOSE) out.push({ one: hexOf(a.rgb), other: hexOf(b.rgb) })
    }
  })
  for (const { value: sight } of SIGHTS) {
    // with no colour at all most pairs are alike, and naming them would hide the ones that matter
    if (sight === 'grey') continue
    all.forEach((a, i) => {
      for (const b of all.slice(i + 1)) {
        if (distance(a.rgb, b.rgb) < CLOSE) continue
        if (distance(seenAs(a.rgb, sight), seenAs(b.rgb, sight)) < CLOSE) {
          out.push({ one: hexOf(a.rgb), other: hexOf(b.rgb), sight })
        }
      }
    })
  }
  return out
}
