export type PatternKind =
  'stripes' | 'dots' | 'grid' | 'checks' | 'triangles' | 'waves' | 'plus' | 'grain'

export const PATTERNS: { value: PatternKind; label: string }[] = [
  { value: 'stripes', label: 'Stripes' },
  { value: 'dots', label: 'Dots' },
  { value: 'grid', label: 'Lines' },
  { value: 'checks', label: 'Checks' },
  { value: 'triangles', label: 'Triangles' },
  { value: 'waves', label: 'Waves' },
  { value: 'plus', label: 'Plus signs' },
  { value: 'grain', label: 'Grain' },
]

export interface PatternOptions {
  kind: PatternKind
  back: string
  front: string
  /** pixels until it repeats */
  size: number
  /** how much of that the drawing takes, in percent */
  weight: number
  /** degrees */
  angle: number
}

/**
 * A turned pattern repeats in upright squares only when the turn is a step of so
 * many cells across for so many down. These are close enough together that nobody
 * misses the angles between them.
 */
const TURNS = [
  [0, 1],
  [1, 5],
  [1, 4],
  [1, 3],
  [2, 5],
  [1, 2],
  [3, 5],
  [2, 3],
  [3, 4],
  [4, 5],
  [1, 1],
  [5, 4],
  [4, 3],
  [3, 2],
  [5, 3],
  [2, 1],
  [5, 2],
  [3, 1],
  [4, 1],
  [5, 1],
]

export interface Lattice {
  /** degrees it is really turned by */
  angle: number
  /** side of one cell, changed by less than a pixel */
  cell: number
  /** side of the upright square that repeats, in whole pixels */
  side: number
}

export function latticeOf(angle: number, size: number): Lattice {
  const quarter = Math.floor(angle / 90)
  const rest = angle - quarter * 90
  let best = { off: Infinity, turn: 0, long: 1 }
  for (const [across, down] of [...TURNS, [1, 0]]) {
    const turn = (Math.atan2(across, down) * 180) / Math.PI
    const off = Math.abs(turn - rest)
    if (off < best.off) best = { off, turn, long: Math.hypot(across, down) }
  }
  const side = Math.max(1, Math.round(size * best.long))
  return { angle: quarter * 90 + best.turn, cell: side / best.long, side }
}

const n = (value: number) => String(Number(value.toFixed(3)))

/** One tile, drawn in a square of `size`; what is around it repeats it. */
function drawing({ kind, front, size, weight }: PatternOptions): string {
  const share = weight / 100
  const half = size / 2
  const line = n(size * share)
  switch (kind) {
    case 'stripes':
      return `<rect width="${line}" height="${size}" fill="${front}"/>`
    case 'dots':
      return `<circle cx="${n(half)}" cy="${n(half)}" r="${n(half * share)}" fill="${front}"/>`
    case 'grid':
      // half of each line at either edge, so that it is whole where tiles meet
      return `<path d="M0 0H${size}M0 ${size}H${size}M0 0V${size}M${size} 0V${size}" stroke="${front}" stroke-width="${n(size * share * 0.5)}"/>`
    case 'checks':
      return `<path d="M0 0H${n(half)}V${n(half)}H0ZM${n(half)} ${n(half)}H${size}V${size}H${n(half)}Z" fill="${front}"/>`
    case 'triangles':
      return `<path d="M${n(half * (1 - share))} ${n(half + half * share)}L${n(half)} ${n(half - half * share)}L${n(half + half * share)} ${n(half + half * share)}Z" fill="${front}"/>`
    case 'waves':
      return `<path d="M${n(-half)} ${n(half)}Q${n(-half / 2)} 0 0 ${n(half)}T${n(half)} ${n(half)}T${size} ${n(half)}T${n(size + half)} ${n(half)}" fill="none" stroke="${front}" stroke-width="${n(size * share * 0.5)}"/>`
    case 'plus': {
      const arm = half * 0.6
      return `<path d="M${n(half - arm)} ${n(half)}H${n(half + arm)}M${n(half)} ${n(half - arm)}V${n(half + arm)}" stroke="${front}" stroke-width="${n(size * share * 0.4)}"/>`
    }
    case 'grain':
      return ''
  }
}

const grain = ({ front, weight }: PatternOptions, side: number) => {
  const { r, g, b } = parts(front)
  return `<filter id="n" color-interpolation-filters="sRGB" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency=".8" numOctaves="3" stitchTiles="stitch"/><feColorMatrix values="0 0 0 0 ${n(r)} 0 0 0 0 ${n(g)} 0 0 0 0 ${n(b)} 0 0 0 ${n(weight / 40)} ${n(-weight / 100)}"/></filter><rect width="${side}" height="${side}" filter="url(#n)"/>`
}

const parts = (hex: string) => {
  const [r, g, b] = hex.match(/[\da-f]{2}/gi)!.map((pair) => parseInt(pair, 16) / 255)
  return { r, g, b }
}

/** Noise has to be large enough that nobody sees it repeat. */
const GRAIN_SIDE = 256

const cells = (options: PatternOptions, { angle, cell }: Lattice, from = 0) =>
  `<pattern id="p" width="${n(cell)}" height="${n(cell)}" patternUnits="userSpaceOnUse"${angle ? ` patternTransform="${from ? `translate(${from})` : ''}rotate(${Number(angle.toFixed(6))})"` : ''}>${drawing({ ...options, size: cell })}</pattern>`

export function patternSvg(options: PatternOptions, width: number, height: number): string {
  const { kind, back, size, angle } = options
  const open = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`
  const ground = `<rect width="100%" height="100%" fill="${back}"/>`
  const pattern =
    kind === 'grain'
      ? `<pattern id="p" width="${GRAIN_SIDE}" height="${GRAIN_SIDE}" patternUnits="userSpaceOnUse">${grain(options, GRAIN_SIDE)}</pattern>`
      : // stripes go on without an end, so they can be turned by any angle
        cells(
          options,
          kind === 'stripes' ? { angle, cell: size, side: size } : latticeOf(angle, size),
          // CSS counts from the corner its line leaves
          kind === 'stripes' && angle > 90 ? width : 0,
        )
  return `${open}<defs>${pattern}</defs>${ground}<rect width="100%" height="100%" fill="url(#p)"/></svg>\n`
}

/** As short as a data: address can be: only the signs that would end it are written as codes. */
export const dataUrl = (svg: string) =>
  `data:image/svg+xml,${svg
    .trim()
    .replace(/"/g, "'")
    .replace(/%/g, '%25')
    .replace(/#/g, '%23')
    .replace(/</g, '%3C')
    .replace(/>/g, '%3E')}`

export function patternCss(options: PatternOptions): string {
  const { kind, back, size, angle } = options
  if (kind === 'grain') {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${GRAIN_SIDE}" height="${GRAIN_SIDE}">${grain(options, GRAIN_SIDE)}</svg>`
    return `background-color: ${back};\nbackground-image: url("${dataUrl(svg)}");\n`
  }
  if (kind === 'stripes') {
    const line = n((size * options.weight) / 100)
    return `background: repeating-linear-gradient(\n  ${(angle + 90) % 360}deg,\n  ${options.front} 0 ${line}px,\n  ${back} ${line}px ${size}px\n);\n`
  }
  const lattice = latticeOf(angle, size)
  const { side } = lattice
  const svg =
    lattice.angle === 0
      ? `<svg xmlns="http://www.w3.org/2000/svg" width="${side}" height="${side}">${drawing({ ...options, size: side })}</svg>`
      : `<svg xmlns="http://www.w3.org/2000/svg" width="${side}" height="${side}"><defs>${cells(options, lattice)}</defs><rect width="${side}" height="${side}" fill="url(#p)"/></svg>`
  return `background-color: ${back};\nbackground-image: url("${dataUrl(svg)}");\n`
}
