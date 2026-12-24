import type { Rgb } from '../../image/formats/colorFormats'
import { COLOUR_NAMES } from './names'

export type { Rgb } from '../../image/formats/colorFormats'

/** Colours in and out of the spaces CSS knows. Red, green and blue go from 0 to 255. */

export interface Colour {
  rgb: Rgb
  /** 0 to 1 */
  alpha: number
}

/** Lightness 0 to 1, colourfulness from 0 to about 0.4, hue in degrees. */
export interface Oklch {
  l: number
  c: number
  h: number
}
export type Oklab = [l: number, a: number, b: number]

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value))
const turn = (degrees: number) => ((degrees % 360) + 360) % 360

/** The curve of a screen, taken away and put back. */
export const toLinear = (value: number) => {
  const v = value / 255
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
}
export const fromLinear = (v: number) =>
  255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * Math.max(0, v) ** (1 / 2.4) - 0.055)

/** Björn Ottosson's Oklab, where equal steps look equal. */
export function rgbToOklab(rgb: Rgb): Oklab {
  const [r, g, b] = rgb.map(toLinear)
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ]
}

function oklabToLinear([L, a, b]: Oklab): Rgb {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ]
}

/** A screen's red, green and blue cannot make every colour there is. */
const fits = (linear: Rgb) => linear.every((v) => v >= -0.0001 && v <= 1.0001)

export const oklabToRgb = (lab: Oklab): Rgb =>
  oklabToLinear(lab).map((v) => clamp(fromLinear(clamp(v, 0, 1)), 0, 255)) as Rgb

export function rgbToOklch(rgb: Rgb): Oklch {
  const [l, a, b] = rgbToOklab(rgb)
  const c = Math.hypot(a, b)
  // the hue of a grey is only noise
  return { l, c: c < 0.0002 ? 0 : c, h: c < 0.0002 ? 0 : turn((Math.atan2(b, a) * 180) / Math.PI) }
}

const labOf = ({ l, c, h }: Oklch): Oklab => {
  const angle = (h * Math.PI) / 180
  return [l, c * Math.cos(angle), c * Math.sin(angle)]
}

/** The colour on a screen; one it cannot show loses colourfulness and keeps its hue. */
export function oklchToRgb(colour: Oklch): { rgb: Rgb; clipped: boolean } {
  const l = clamp(colour.l, 0, 1)
  if (l >= 0.99999) return { rgb: [255, 255, 255], clipped: colour.c > 0.001 }
  if (l <= 0) return { rgb: [0, 0, 0], clipped: colour.c > 0.001 }
  if (fits(oklabToLinear(labOf({ ...colour, l })))) {
    return { rgb: oklabToRgb(labOf({ ...colour, l })), clipped: false }
  }
  let low = 0
  let high = colour.c
  for (let i = 0; i < 24; i++) {
    const c = (low + high) / 2
    if (fits(oklabToLinear(labOf({ ...colour, l, c })))) low = c
    else high = c
  }
  return { rgb: oklabToRgb(labOf({ ...colour, l, c: low })), clipped: true }
}

export function hslToRgb(h: number, s: number, l: number): Rgb {
  const hue = turn(h)
  const chroma = (1 - Math.abs(2 * l - 1)) * s
  const part = (n: number) => {
    const k = (n + hue / 30) % 12
    return 255 * (l - (chroma / 2) * Math.max(-1, Math.min(k - 3, 9 - k, 1)))
  }
  return [part(0), part(8), part(4)]
}

type Three = [number, number, number]
const times = (m: number[], [a, b, c]: Three): Three => [
  m[0] * a + m[1] * b + m[2] * c,
  m[3] * a + m[4] * b + m[5] * c,
  m[6] * a + m[7] * b + m[8] * c,
]
/** The matrices of CSS Color 4: paper white to screen white, and to and from the light of a screen. */
const D50_TO_D65 = [
  0.955473421488075, -0.02309845494876471, 0.06325924320057072, -0.0283697093338637,
  1.0099953980813041, 0.021041441191917323, 0.012314014864481998, -0.020507649298898964,
  1.330365926242124,
]
const XYZ_TO_RGB = [
  3.2409699419045226, -1.537383177570094, -0.4986107602930034, -0.9692436362808796,
  1.8759675015077202, 0.04155505740717559, 0.05563007969699366, -0.20397695888897652,
  1.0569715142428786,
]
const P3_TO_XYZ = [
  0.4865709486482162, 0.26566769316909306, 0.1982172852343625, 0.2289745640697488,
  0.6917385218365064, 0.079286914093745, 0, 0.04511338185890264, 1.043944368900976,
]
const screen = (linear: Three): Rgb =>
  linear.map((v) => clamp(fromLinear(clamp(v, 0, 1)), 0, 255)) as Rgb

/** The older Lab of print: lightness 0 to 100, a and b to about 125. */
function labToRgb(l: number, a: number, b: number): Rgb {
  const y = (l + 16) / 116
  const cube = (v: number) => (v ** 3 > 216 / 24389 ? v ** 3 : (116 * v - 16) / (24389 / 27))
  const xyz: Three = [
    cube(a / 500 + y) * 0.9642956764295677,
    l > 8 ? y ** 3 : l / (24389 / 27),
    cube(y - b / 200) * 0.8251046025104602,
  ]
  return screen(times(XYZ_TO_RGB, times(D50_TO_D65, xyz)))
}

export const hexOf = (rgb: Rgb, alpha = 1): string => {
  const byte = (v: number) => clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0')
  return `#${rgb.map(byte).join('')}${alpha < 1 ? byte(alpha * 255) : ''}`
}

/** A colour as CSS or people write it; undefined when it is none. */
export function readColour(given: string): Colour | undefined {
  const text = given.trim().toLowerCase().replace(/;$/, '')
  if (text === 'transparent') return { rgb: [0, 0, 0], alpha: 0 }
  const hex =
    COLOUR_NAMES.get(text) ?? (/^#?([\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})$/.test(text) ? text : '')
  if (hex) {
    const short = hex.replace('#', '')
    const digits = short.length < 6 ? [...short].map((d) => d + d).join('') : short
    const bytes = digits.match(/../g)!.map((pair) => parseInt(pair, 16))
    return { rgb: bytes.slice(0, 3) as Rgb, alpha: bytes.length > 3 ? bytes[3] / 255 : 1 }
  }
  const found = /^(rgb|hsl|hwb|oklch|oklab|lab|lch|cmyk|color)a?\(\s*([^()]*)\)$/.exec(text)
  // three plain numbers are red, green and blue
  const [, kind, inside] =
    found ?? (/^\d{1,3}(?:[\s,]+\d{1,3}){2}$/.test(text) ? ['', 'rgb', text] : [])
  if (!kind) return undefined
  const parts = inside!.trim().split(/[\s,/]+/)
  // color(display-p3 1 0 0) says first which screen is meant
  const gamut = kind === 'color' ? parts.shift() : undefined
  const channels = kind === 'cmyk' ? 4 : 3
  if (parts.length !== channels && parts.length !== channels + 1) return undefined
  /** a number, a percentage of `full`, or none */
  const read = (part: string, full: number): number => {
    if (part === 'none') return 0
    const match = /^([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)(%|deg|rad|turn|grad)?$/.exec(part)
    if (!match) return NaN
    const n = Number(match[1])
    const unit = { '%': full / 100, deg: 1, rad: 180 / Math.PI, turn: 360, grad: 0.9 }[match[2]]
    return n * (unit ?? 1)
  }
  const alpha = parts.length > channels ? clamp(read(parts[channels], 1), 0, 1) : 1
  /** 0 to 1 out of 50% or, in the newer way of writing it, 50 */
  const share = (part: string) => clamp(read(part, 100) / 100, 0, 1)
  let rgb: Rgb
  if (kind === 'color') {
    const values = parts.slice(0, 3).map((p) => read(p, 1)) as Three
    if (gamut === 'srgb') rgb = values.map((v) => clamp(v * 255, 0, 255)) as Rgb
    else if (gamut === 'srgb-linear') rgb = screen(values)
    else if (gamut === 'display-p3') {
      rgb = screen(
        times(XYZ_TO_RGB, times(P3_TO_XYZ, values.map((v) => toLinear(v * 255)) as Three)),
      )
    } else return undefined
  } else if (kind === 'lab')
    rgb = labToRgb(read(parts[0], 100), read(parts[1], 125), read(parts[2], 125))
  else if (kind === 'lch') {
    const [c, h] = [Math.max(0, read(parts[1], 150)), (read(parts[2], 360) * Math.PI) / 180]
    rgb = labToRgb(read(parts[0], 100), c * Math.cos(h), c * Math.sin(h))
  } else if (kind === 'rgb') rgb = parts.slice(0, 3).map((p) => clamp(read(p, 255), 0, 255)) as Rgb
  else if (kind === 'hsl') rgb = hslToRgb(read(parts[0], 360), share(parts[1]), share(parts[2]))
  else if (kind === 'hwb') {
    const [white, black] = [share(parts[1]), share(parts[2])]
    const sum = white + black
    rgb =
      sum >= 1
        ? ([0, 0, 0].map(() => (255 * white) / sum) as Rgb)
        : (hslToRgb(read(parts[0], 360), 1, 0.5).map((v) => v * (1 - sum) + 255 * white) as Rgb)
  } else if (kind === 'cmyk') {
    const [c, m, y, k] = parts.map(share)
    rgb = [c, m, y].map((v) => 255 * (1 - v) * (1 - k)) as Rgb
  } else if (kind === 'oklch') {
    rgb = oklchToRgb({
      l: read(parts[0], 1),
      c: Math.max(0, read(parts[1], 0.4)),
      h: turn(read(parts[2], 360)),
    }).rgb
  } else {
    const [l, a, b] = [read(parts[0], 1), read(parts[1], 0.4), read(parts[2], 0.4)]
    const c = Math.hypot(a, b)
    rgb = oklchToRgb({ l, c, h: turn((Math.atan2(b, a) * 180) / Math.PI) }).rgb
  }
  return [...rgb, alpha].some(Number.isNaN) ? undefined : { rgb, alpha }
}

const short = (value: number, digits: number) => String(Number(value.toFixed(digits)))
export const oklchText = (rgb: Rgb, alpha = 1): string => {
  const { l, c, h } = rgbToOklch(rgb)
  const end = alpha < 1 ? ` / ${short(alpha, 2)}` : ''
  return `oklch(${short(l * 100, 3)}% ${short(c, 5)} ${short(h, 2)}${end})`
}

/** With a digit after the point: in whole numbers many colours would come back as another. */
export function hslText([r, g, b]: Rgb): string {
  const [red, green, blue] = [r / 255, g / 255, b / 255]
  const [high, low] = [Math.max(red, green, blue), Math.min(red, green, blue)]
  const l = (high + low) / 2
  const d = high - low
  const s = d ? d / (1 - Math.abs(2 * l - 1)) : 0
  const h = !d
    ? 0
    : high === red
      ? ((green - blue) / d) % 6
      : high === green
        ? (blue - red) / d + 2
        : (red - green) / d + 4
  return `hsl(${short(turn(h * 60), 1)}, ${short(s * 100, 1)}%, ${short(l * 100, 1)}%)`
}

/** How far apart two colours look, in hundredths; below about 2 they look the same. */
export function distance(one: Rgb, other: Rgb): number {
  const a = rgbToOklab(one)
  const b = rgbToOklab(other)
  return 100 * Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
}

export function nearestName(rgb: Rgb): { name: string; hex: string; exact: boolean } {
  let best = { name: '', hex: '', far: Infinity }
  for (const [name, hex] of COLOUR_NAMES) {
    const far = distance(rgb, readColour(hex)!.rgb)
    if (far < best.far) best = { name, hex, far }
  }
  return { name: best.name, hex: best.hex, exact: hexOf(rgb) === best.hex }
}

/** Part of the way from one to the other, as an eye would expect it. */
export function mix(from: Rgb, to: Rgb, share: number): Rgb {
  const a = rgbToOklab(from)
  const b = rgbToOklab(to)
  return oklabToRgb(a.map((v, i) => v + (b[i] - v) * share) as Oklab)
}
