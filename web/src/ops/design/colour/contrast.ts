import { hexOf, oklchToRgb, readColour, rgbToOklch, toLinear, type Colour, type Rgb } from './space'

/** Contrast by the Web Content Accessibility Guidelines 2.2. */

export const luminance = (rgb: Rgb): number => {
  const [r, g, b] = rgb.map(toLinear)
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

/** From 1, the same, to 21, black on white. */
export function contrast(one: Rgb, other: Rgb): number {
  const [a, b] = [luminance(one), luminance(other)]
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
}

/** A see-through colour as it looks on what is behind it. */
export const layOver = ({ rgb, alpha }: Colour, behind: Rgb): Rgb =>
  rgb.map((v, i) => v * alpha + behind[i] * (1 - alpha)) as Rgb

export const RULES = [
  { name: 'Text', least: 4.5, level: 'AA' },
  { name: 'Large text, from 24 px or 19 px bold', least: 3, level: 'AA' },
  { name: 'Icons and borders of buttons', least: 3, level: 'AA' },
  { name: 'Text, strict', least: 7, level: 'AAA' },
  { name: 'Large text, strict', least: 4.5, level: 'AAA' },
] as const

/** Never rounded up: 4.49 is not enough, and must not be shown as 4.5. */
export const ratioText = (ratio: number) => (Math.floor(ratio * 100) / 100).toFixed(2)

/**
 * The nearest colour with the same hue that stands out enough, darker or
 * lighter; undefined when even black and white do not, which cannot happen
 * below 4.58 but can above it. What it stands against may change with it, as
 * see-through text does with its background.
 */
export function fixContrast(
  colour: Rgb,
  against: Rgb | ((made: Rgb) => Rgb),
  least: number,
): string | undefined {
  const enough = (made: Rgb) =>
    contrast(made, typeof against === 'function' ? against(made) : against) >= least
  if (enough(colour)) return hexOf(colour)
  const own = rgbToOklch(colour)
  const tries: { hex: string; far: number }[] = []
  for (const end of [0, 1]) {
    const at = (l: number) => {
      const hex = hexOf(oklchToRgb({ ...own, l }).rgb)
      return { hex, ok: enough(readColour(hex)!.rgb) }
    }
    if (!at(end).ok) continue
    let [bad, good] = [own.l, end as number]
    for (let i = 0; i < 24; i++) {
      const middle = (bad + good) / 2
      if (at(middle).ok) good = middle
      else bad = middle
    }
    tries.push({ hex: at(good).hex, far: Math.abs(good - own.l) })
  }
  return tries.sort((a, b) => a.far - b.far)[0]?.hex
}
