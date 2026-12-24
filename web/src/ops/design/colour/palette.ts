import { hexOf, oklchToRgb, readColour, rgbToOklch, type Rgb } from './space'

export type Harmony = 'complement' | 'neighbours' | 'split' | 'three' | 'four' | 'one'

export const HARMONIES: { value: Harmony; label: string; turns: number[] }[] = [
  { value: 'neighbours', label: 'Neighbours', turns: [-60, -30, 0, 30, 60] },
  { value: 'complement', label: 'Opposite', turns: [0, 180] },
  { value: 'split', label: 'Split opposite', turns: [0, 150, 210] },
  { value: 'three', label: 'Three apart', turns: [0, 120, 240] },
  { value: 'four', label: 'Four apart', turns: [0, 90, 180, 270] },
  { value: 'one', label: 'One hue', turns: [] },
]

/** Colours that go with this one, by their place around the circle of hues. */
export function harmony(rgb: Rgb, kind: Harmony): string[] {
  const own = rgbToOklch(rgb)
  if (kind === 'one') {
    // spread over the light and dark there is room for, with the colour itself among them
    const steps = [0.25, 0.42, 0.6, 0.77, 0.92]
    const nearest = steps.reduce((a, b) => (Math.abs(b - own.l) < Math.abs(a - own.l) ? b : a))
    return steps.map((l) =>
      l === nearest
        ? hexOf(rgb)
        : hexOf(oklchToRgb({ ...own, l, c: own.c * (l > 0.85 ? 0.5 : 1) }).rgb),
    )
  }
  // at the lightness of yellow no other hue has any colour left
  const l = own.c > 0.04 ? Math.min(own.l, 0.8) : own.l
  const { turns } = HARMONIES.find(({ value }) => value === kind)!
  return turns.map((by) => (by ? hexOf(oklchToRgb({ ...own, l, h: own.h + by }).rgb) : hexOf(rgb)))
}

export const STEPS = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950] as const
const LIGHT = [0.975, 0.945, 0.89, 0.82, 0.73, 0.64, 0.555, 0.475, 0.4, 0.335, 0.255]
/** Pale and very dark steps hold less colour, or they look dirty or loud. */
const STRENGTH = [0.18, 0.32, 0.55, 0.78, 0.95, 1, 0.98, 0.9, 0.78, 0.65, 0.48]

export interface Step {
  step: number
  hex: string
  /** the colour that was asked for stands here as it is */
  own: boolean
}

/** Eleven steps from nearly white to nearly black, as Tailwind numbers them. */
export function scaleOf(rgb: Rgb): Step[] {
  const own = rgbToOklch(rgb)
  const at = LIGHT.reduce(
    (best, l, i) => (Math.abs(l - own.l) < Math.abs(LIGHT[best] - own.l) ? i : best),
    0,
  )
  const full = own.c / STRENGTH[at]
  return STEPS.map((step, i) => ({
    step,
    own: i === at,
    hex:
      i === at
        ? hexOf(rgb)
        : hexOf(oklchToRgb({ l: LIGHT[i], c: full * STRENGTH[i], h: own.h }).rgb),
  }))
}

export interface Named {
  name: string
  hex: string
}

/** A name fit for CSS: letters, digits and dashes, not starting with a digit. */
export const cssName = (text: string) =>
  text
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}_-]+/gu, '-')
    .replace(/^-+|-+$/g, '')
    .replace(/^(?=\d)/, 'c') || 'colour'

export type PaletteStyle = 'css' | 'tailwind' | 'json' | 'list'

export function writePalette(colours: Named[], style: PaletteStyle): string {
  if (style === 'list') return `${colours.map(({ hex }) => hex).join('\n')}\n`
  if (style === 'json') {
    return `${JSON.stringify(Object.fromEntries(colours.map(({ name, hex }) => [name, hex])), null, 2)}\n`
  }
  const lead = style === 'tailwind' ? '--color-' : '--'
  const lines = colours.map(({ name, hex }) => `  ${lead}${name}: ${hex};`)
  return `${style === 'tailwind' ? '@theme' : ':root'} {\n${lines.join('\n')}\n}\n`
}

const ink = (hex: string) => (rgbToOklch(readColour(hex)!.rgb).l > 0.65 ? '#000000' : '#ffffff')

/** The colours side by side with their codes, as a picture. */
export function palettePicture(colours: Named[]): string {
  const [width, height] = [160, 200]
  const parts = colours.map(
    ({ hex }, i) =>
      `<rect x="${i * width}" width="${width}" height="${height}" fill="${hex}"/><text x="${i * width + 14}" y="${height - 16}" font-family="ui-monospace,Consolas,monospace" font-size="16" fill="${ink(hex)}">${hex}</text>`,
  )
  const full = width * colours.length
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${full}" height="${height}" viewBox="0 0 ${full} ${height}">${parts.join('')}</svg>\n`
}
