import { COLOUR_NAMES } from '../../design/colour/names'
import { find, int, type Node } from './xml'

export interface Rgba {
  r: number
  g: number
  b: number
  a: number
}

/** The colours a slide's names stand for: its theme's, and which of them is text and which paper. */
export interface Palette {
  theme: Record<string, string>
  map: Record<string, string>
}

/** Office shortens the names that style sheets have: dkBlue, ltGray, medOrchid. */
const named = (name: string) =>
  COLOUR_NAMES.get(
    name
      .replace(/^dk(?=[A-Z])/, 'dark')
      .replace(/^lt(?=[A-Z])/, 'light')
      .replace(/^med(?=[A-Z])/, 'medium')
      .toLowerCase(),
  )?.slice(1) ?? '808080'

const fromHex = (hex: string): Rgba => ({
  r: parseInt(hex.slice(0, 2), 16) || 0,
  g: parseInt(hex.slice(2, 4), 16) || 0,
  b: parseInt(hex.slice(4, 6), 16) || 0,
  a: 1,
})

function toHsl({ r, g, b }: Rgba): [number, number, number] {
  const [x, y, z] = [r / 255, g / 255, b / 255]
  const [high, low] = [Math.max(x, y, z), Math.min(x, y, z)]
  const l = (high + low) / 2
  const d = high - low
  if (!d) return [0, 0, l]
  const s = d / (1 - Math.abs(2 * l - 1))
  const h = high === x ? ((y - z) / d + 6) % 6 : high === y ? (z - x) / d + 2 : (x - y) / d + 4
  return [h / 6, s, l]
}
function fromHsl(h: number, s: number, l: number, a: number): Rgba {
  const at = (n: number) => {
    const k = (n + h * 12) % 12
    return (l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1))) * 255
  }
  return { r: at(0), g: at(8), b: at(4), a }
}
const linear = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
const screen = (v: number) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055)
const clamp = (v: number) => Math.min(1, Math.max(0, v))

/** `own` is the colour a style leaves open, called phClr in a theme. */
export function readColour(node: Node | undefined, palette: Palette, own?: Rgba): Rgba | undefined {
  if (!node) return undefined
  const value = node.attrs.val
  let colour: Rgba | undefined
  if (node.name === 'srgbClr') colour = fromHex(value ?? '')
  else if (node.name === 'sysClr')
    colour = fromHex(node.attrs.lastClr ?? (value === 'window' ? 'FFFFFF' : '000000'))
  else if (node.name === 'prstClr') colour = fromHex(named(value ?? ''))
  else if (node.name === 'scrgbClr') {
    const [r, g, b] = ['r', 'g', 'b'].map((c) => screen(clamp(int(node.attrs[c]) / 100_000)) * 255)
    colour = { r, g, b, a: 1 }
  } else if (node.name === 'hslClr') {
    colour = fromHsl(
      int(node.attrs.hue) / 21_600_000,
      int(node.attrs.sat) / 1e5,
      int(node.attrs.lum) / 1e5,
      1,
    )
  } else if (node.name === 'schemeClr') {
    if (value === 'phClr') colour = own && { ...own }
    else {
      const name = palette.map[value ?? ''] ?? value ?? ''
      colour = fromHex(palette.theme[name] ?? palette.theme[value ?? ''] ?? '000000')
    }
  }
  if (!colour) return undefined
  for (const change of node.children) {
    const by = int(change.attrs.val, 100_000) / 100_000
    let [h, s, l] = toHsl(colour)
    if (change.name === 'alpha') colour.a = by
    else if (
      change.name === 'lumMod' ||
      change.name === 'lumOff' ||
      change.name === 'satMod' ||
      change.name === 'satOff' ||
      change.name === 'lum' ||
      change.name === 'hueOff'
    ) {
      if (change.name === 'lumMod') l *= by
      if (change.name === 'lumOff') l += by
      if (change.name === 'lum') l = by
      if (change.name === 'satMod') s *= by
      if (change.name === 'satOff') s += by
      if (change.name === 'hueOff') h = (h + int(change.attrs.val) / 21_600_000 + 1) % 1
      colour = fromHsl(h, clamp(s), clamp(l), colour.a)
    } else if (change.name === 'tint' || change.name === 'shade') {
      // both are mixed in light and not in the numbers of the screen
      const mix = (v: number) => {
        const light = linear(v / 255)
        return screen(clamp(change.name === 'tint' ? light * by + (1 - by) : light * by)) * 255
      }
      colour = { r: mix(colour.r), g: mix(colour.g), b: mix(colour.b), a: colour.a }
    } else if (change.name === 'gray') {
      const grey: number = 0.2126 * colour.r + 0.7152 * colour.g + 0.0722 * colour.b
      colour = { r: grey, g: grey, b: grey, a: colour.a }
    } else if (change.name === 'inv') {
      colour = { r: 255 - colour.r, g: 255 - colour.g, b: 255 - colour.b, a: colour.a }
    }
  }
  return colour
}

/** The colour inside of a <a:solidFill> and its like. */
export const colourIn = (node: Node | undefined, palette: Palette, own?: Rgba) =>
  readColour(
    node?.children.find(({ name }) => name.endsWith('Clr')),
    palette,
    own,
  )

export const css = ({ r, g, b, a }: Rgba) =>
  `rgba(${Math.round(r)}, ${Math.round(g)}, ${Math.round(b)}, ${Number(a.toFixed(3))})`

export function readPalette(theme: Node | undefined, map: Node | undefined): Palette {
  const out: Palette = { theme: {}, map: { ...map?.attrs } }
  for (const entry of find(theme, 'themeElements', 'clrScheme')?.children ?? []) {
    const [colour] = entry.children
    if (colour) out.theme[entry.name] = colour.attrs.lastClr ?? colour.attrs.val ?? '000000'
  }
  return out
}
