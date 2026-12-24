/** Sizes for the web: rem, type that grows with the window, scales and columns. */

const n = (value: number, digits = 4) => String(Number(value.toFixed(digits)))

export const toRem = (px: number, base: number) => `${n(px / base)}rem`

/** "24px", "1.5rem", "150%" and a bare 24, all as pixels. */
export function readSize(text: string, base: number): number | undefined {
  const found = /^(-?(?:\d+\.?\d*|\.\d+))\s*(px|rem|em|%|pt|cm|mm|in)?$/i.exec(text.trim())
  if (!found) return undefined
  const value = Number(found[1])
  const unit = (found[2] ?? 'px').toLowerCase()
  const per: Record<string, number> = {
    px: 1,
    rem: base,
    em: base,
    '%': base / 100,
    pt: 96 / 72,
    cm: 96 / 2.54,
    mm: 96 / 25.4,
    in: 96,
  }
  return value * per[unit]
}

export interface Fluid {
  /** pixels at the narrow and at the wide window */
  small: number
  large: number
  narrow: number
  wide: number
  base: number
}

/** clamp(): between two window widths the size goes along a straight line. */
export function fluidSize({ small, large, narrow, wide, base }: Fluid): string {
  if (small === large) return toRem(small, base)
  const slope = (large - small) / (wide - narrow)
  const start = small - slope * narrow
  const middle = `${n(start / base)}rem ${slope < 0 ? '-' : '+'} ${n(Math.abs(slope) * 100)}vw`
  const [low, high] = [Math.min(small, large), Math.max(small, large)]
  return `clamp(${toRem(low, base)}, ${middle}, ${toRem(high, base)})`
}

/** What such a size is in a window of this width. */
export function fluidAt({ small, large, narrow, wide }: Fluid, width: number): number {
  const share = Math.min(1, Math.max(0, (width - narrow) / (wide - narrow)))
  return small + (large - small) * share
}

/**
 * Text that grows only with the window does not grow when somebody zooms in, so
 * the guidelines want the large size to be at most two and a half times the small.
 */
export const zoomTrouble = ({ small, large }: Fluid) =>
  Math.max(small, large) > 2.5 * Math.min(small, large)

export const RATIOS = [
  { value: '1.067', label: '1.067 · Minor second' },
  { value: '1.125', label: '1.125 · Major second' },
  { value: '1.2', label: '1.2 · Minor third' },
  { value: '1.25', label: '1.25 · Major third' },
  { value: '1.333', label: '1.333 · Perfect fourth' },
  { value: '1.414', label: '1.414 · Augmented fourth' },
  { value: '1.5', label: '1.5 · Perfect fifth' },
  { value: '1.618', label: '1.618 · Golden ratio' },
] as const

const TYPE_NAMES = ['xs', 'sm', 'base', 'lg', 'xl', '2xl', '3xl', '4xl', '5xl']

export interface NamedSize {
  name: string
  px: number
}

export const typeScale = (base: number, ratio: number): NamedSize[] =>
  TYPE_NAMES.map((name, i) => ({ name, px: base * ratio ** (i - 2) }))

const SPACES = [0.25, 0.5, 0.75, 1, 1.5, 2, 3, 4, 6, 8]
export const spaceScale = (unit: number): NamedSize[] =>
  SPACES.map((times, i) => ({ name: String(i + 1), px: unit * times }))

export const scaleCss = (sizes: NamedSize[], lead: string, base: number) =>
  `:root {\n${sizes.map(({ name, px }) => `  --${lead}-${name}: ${toRem(px, base)}; /* ${n(px, 2)}px */`).join('\n')}\n}\n`

export interface Columns {
  width: number
  columns: number
  gap: number
  margin: number
}

/** How wide one column comes out, and how wide a few of them with the gaps between. */
export function columnWidths({ width, columns, gap, margin }: Columns): number[] {
  const one = (width - 2 * margin - gap * (columns - 1)) / columns
  return Array.from({ length: columns }, (_, i) => one * (i + 1) + gap * i)
}

export const columnsCss = ({ width, columns, gap, margin }: Columns) => `.grid {
  display: grid;
  grid-template-columns: repeat(${columns}, minmax(0, 1fr));
  gap: ${n(gap)}px;
  box-sizing: border-box;
  max-width: ${n(width)}px;
  margin-inline: auto;
  padding-inline: ${n(margin)}px;
}
.span-2 {
  grid-column: span 2;
}
`
