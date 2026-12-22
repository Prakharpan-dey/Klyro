/**
 * Colour notations for the palette and picker tools: one RGB triple written
 * the ways a designer or a stylesheet wants it, and a palette written out as
 * a list, as CSS custom properties or as JSON.
 */

export type Rgb = [number, number, number]

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))
const byte = (v: number) => clamp(Math.round(v), 0, 255)

export function rgbToHex([r, g, b]: Rgb): string {
  return '#' + [r, g, b].map((v) => byte(v).toString(16).padStart(2, '0')).join('')
}

/** Hue in degrees 0–359, saturation and lightness in percent, all rounded. */
export function rgbToHsl([r, g, b]: Rgb): [number, number, number] {
  const rn = byte(r) / 255
  const gn = byte(g) / 255
  const bn = byte(b) / 255
  const max = Math.max(rn, gn, bn)
  const min = Math.min(rn, gn, bn)
  const l = (max + min) / 2
  const d = max - min
  if (d === 0) return [0, 0, Math.round(l * 100)]
  const s = d / (1 - Math.abs(2 * l - 1))
  let h: number
  if (max === rn) h = ((gn - bn) / d) % 6
  else if (max === gn) h = (bn - rn) / d + 2
  else h = (rn - gn) / d + 4
  h = Math.round(h * 60)
  if (h < 0) h += 360
  return [h % 360, Math.round(s * 100), Math.round(l * 100)]
}

/**
 * Naive CMYK in percent, straight from RGB. Printers convert through an ICC
 * profile and land somewhere else; this is the textbook number, good for a
 * ballpark and for tools that ask for one.
 */
export function rgbToCmyk([r, g, b]: Rgb): [number, number, number, number] {
  const rn = byte(r) / 255
  const gn = byte(g) / 255
  const bn = byte(b) / 255
  const k = 1 - Math.max(rn, gn, bn)
  if (k >= 1) return [0, 0, 0, 100]
  const part = (v: number) => Math.round(((1 - v - k) / (1 - k)) * 100)
  return [part(rn), part(gn), part(bn), Math.round(k * 100)]
}

export interface ColorNotations {
  hex: string
  rgb: string
  hsl: string
  cmyk: string
}

export function colorNotations(rgb: Rgb): ColorNotations {
  const [r, g, b] = rgb.map(byte)
  const [h, s, l] = rgbToHsl(rgb)
  const [c, m, y, k] = rgbToCmyk(rgb)
  return {
    hex: rgbToHex(rgb),
    rgb: `rgb(${r}, ${g}, ${b})`,
    hsl: `hsl(${h}, ${s}%, ${l}%)`,
    cmyk: `cmyk(${c}%, ${m}%, ${y}%, ${k}%)`,
  }
}

/** Black or white, whichever reads better on top of this colour. */
export function inkFor([r, g, b]: Rgb): '#000000' | '#ffffff' {
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 140 ? '#000000' : '#ffffff'
}

/* ----------------------------------------------------------------- palette */

export type PaletteFormat = 'hex' | 'css' | 'json'

export interface PaletteColor {
  hex: string
  /** 0…1 */
  share: number
}

export function paletteAsHex(colors: PaletteColor[]): string {
  return colors.map((c) => c.hex).join('\n')
}

export function paletteAsCss(colors: PaletteColor[], prefix = 'color'): string {
  const lines = colors.map((c, i) => `  --${prefix}-${i + 1}: ${c.hex};`)
  return `:root {\n${lines.join('\n')}\n}`
}

export function paletteAsJson(colors: PaletteColor[]): string {
  return JSON.stringify(
    colors.map((c) => ({ hex: c.hex, share: Math.round(c.share * 1000) / 10 })),
    null,
    2,
  )
}

export function formatPalette(colors: PaletteColor[], format: PaletteFormat): string {
  if (format === 'css') return paletteAsCss(colors)
  if (format === 'json') return paletteAsJson(colors)
  return paletteAsHex(colors)
}

/** Share as a percentage for a label: one decimal under 10%, whole above. */
export function formatShare(share: number): string {
  const pct = share * 100
  if (pct > 0 && pct < 0.1) return '<0.1%'
  return pct < 10 ? `${pct.toFixed(1)}%` : `${Math.round(pct)}%`
}
