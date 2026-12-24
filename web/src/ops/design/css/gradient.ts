import type { Raster } from '../../image/engine/pixels'
import { hexOf, oklabToRgb, readColour, rgbToOklab, type Rgb } from '../colour/space'

export type GradientKind = 'linear' | 'radial' | 'conic' | 'mesh'

export interface Stop {
  colour: string
  /** percent along the way */
  at: number
}

export interface Spot {
  colour: string
  /** percent of the width and the height */
  x: number
  y: number
}

export interface Gradient {
  kind: GradientKind
  /** degrees, as CSS counts them: 0 is up, 90 to the right */
  angle: number
  stops: Stop[]
  /** mixed in even steps for the eye, which keeps the middle livelier */
  smooth: boolean
  /** for a mesh: a plain colour with soft spots on it */
  base: string
  spots: Spot[]
}

/** How far a soft spot reaches, in percent. */
const REACH = 60

const sorted = (stops: Stop[]) =>
  stops
    .map((s, i) => ({ s, i }))
    .sort((a, b) => a.s.at - b.s.at || a.i - b.i)
    .map(({ s }) => s)

export function gradientCss(gradient: Gradient): string {
  const { kind, angle, smooth, base, spots } = gradient
  if (kind === 'mesh') {
    const layers = spots.map(
      ({ colour, x, y }) =>
        `    radial-gradient(farthest-corner at ${x}% ${y}%, ${colour} 0%, ${colour}00 ${REACH}%)`,
    )
    return `background-color: ${base};\nbackground-image:\n${layers.join(',\n')};\n`
  }
  const stops = sorted(gradient.stops)
    .map(({ colour, at }) => `${colour} ${at}%`)
    .join(', ')
  const lead = (space: string) =>
    ({
      linear: `linear-gradient(${space ? `${space} ` : ''}${angle}deg, `,
      radial: `radial-gradient(circle at center${space ? ` ${space}` : ''}, `,
      conic: `conic-gradient(from ${angle}deg${space ? ` ${space}` : ''}, `,
    })[kind]
  const plain = `background: ${lead('')}${stops});\n`
  // the plain one stays for browsers from before 2023, which skip a line they do not know
  return smooth ? `${plain}background: ${lead('in oklab')}${stops});\n` : plain
}

type Mixer = (t: number) => [number, number, number, number]

/** The colour at any point of the way, from a table: a picture asks millions of times. */
function mixer(stops: Stop[], smooth: boolean): Mixer {
  const points = sorted(stops).map(({ colour, at }) => {
    const { rgb, alpha } = readColour(colour)!
    return { at, alpha, value: smooth ? rgbToOklab(rgb) : rgb }
  })
  const size = 2048
  const table = Array.from({ length: size + 1 }, (_, i): [number, number, number, number] => {
    const at = (i / size) * 100
    const after = points.findIndex((point) => point.at >= at)
    const one = points[after < 0 ? points.length - 1 : Math.max(0, after - 1)]
    const two = points[after < 0 ? points.length - 1 : after]
    const span = two.at - one.at
    const share = span > 0 ? (at - one.at) / span : 1
    const alpha = one.alpha + (two.alpha - one.alpha) * share
    // see-through colours count for less in the mix, or a grey edge appears
    const part = (k: number) => {
      const sum = one.value[k] * one.alpha * (1 - share) + two.value[k] * two.alpha * share
      return alpha ? sum / alpha : 0
    }
    const value: Rgb = [part(0), part(1), part(2)]
    return [...(smooth ? oklabToRgb(value) : value), alpha]
  })
  return (t) => table[t <= 0 ? 0 : t >= 1 ? size : Math.round(t * size)]
}

/** The same as a picture, worked out point by point the way CSS describes it. */
export function gradientPicture(gradient: Gradient, width: number, height: number): Raster {
  const data = new Uint8ClampedArray(width * height * 4)
  const { kind, angle } = gradient
  const put = (i: number, [r, g, b, a]: readonly number[]) => {
    data[i] = r
    data[i + 1] = g
    data[i + 2] = b
    data[i + 3] = a * 255
  }
  if (kind === 'mesh') {
    const base = readColour(gradient.base)!.rgb
    // the first one listed lies on top, so they are painted from the last
    const spots = gradient.spots.toReversed().map(({ colour, x, y }) => {
      const cx = (x / 100) * width
      const cy = (y / 100) * height
      // an ellipse as wide to the side as CSS makes it through the farthest corner
      const rx = Math.max(cx, width - cx) * Math.SQRT2
      const ry = Math.max(cy, height - cy) * Math.SQRT2
      return { rgb: readColour(colour)!.rgb, cx, cy, rx, ry }
    })
    for (let y = 0, i = 0; y < height; y++) {
      for (let x = 0; x < width; x++, i += 4) {
        let [r, g, b] = base
        for (const { rgb, cx, cy, rx, ry } of spots) {
          const away = Math.hypot((x + 0.5 - cx) / rx, (y + 0.5 - cy) / ry)
          const alpha = Math.max(0, 1 - away / (REACH / 100))
          r += (rgb[0] - r) * alpha
          g += (rgb[1] - g) * alpha
          b += (rgb[2] - b) * alpha
        }
        put(i, [r, g, b, 1])
      }
    }
    return { data, width, height }
  }
  const at = mixer(gradient.stops, gradient.smooth)
  const turn = (angle * Math.PI) / 180
  const [sin, cos] = [Math.sin(turn), Math.cos(turn)]
  const long = Math.abs(width * sin) + Math.abs(height * cos)
  const radius = Math.hypot(width, height) / 2
  for (let y = 0, i = 0; y < height; y++) {
    for (let x = 0; x < width; x++, i += 4) {
      const dx = x + 0.5 - width / 2
      const dy = y + 0.5 - height / 2
      let t: number
      if (kind === 'linear') t = (dx * sin - dy * cos) / long + 0.5
      else if (kind === 'radial') t = Math.hypot(dx, dy) / radius
      else {
        t = (Math.atan2(dx, -dy) - turn) / (2 * Math.PI)
        t -= Math.floor(t)
      }
      put(i, at(t))
    }
  }
  return { data, width, height }
}

/** Only what SVG has: it knows no cone, and mixes plainly, so smooth ones get more stops. */
export function gradientSvg(gradient: Gradient, width: number, height: number): string | undefined {
  const { kind, angle, stops, smooth } = gradient
  if (kind === 'conic') return undefined
  const open = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`
  const n = (value: number) => String(Number(value.toFixed(2)))
  const stopTag = (at: number, rgb: Rgb, alpha: number) =>
    `<stop offset="${n(at)}%" stop-color="${hexOf(rgb)}"${alpha < 1 ? ` stop-opacity="${n(alpha)}"` : ''}/>`
  if (kind === 'mesh') {
    const defs = gradient.spots.map(({ colour, x, y }, i) => {
      const rx = Math.max(x, 100 - x) * Math.SQRT2
      const ry = Math.max(y, 100 - y) * Math.SQRT2
      const { rgb } = readColour(colour)!
      return `<radialGradient id="s${i}" gradientUnits="userSpaceOnUse" cx="0" cy="0" r="1" gradientTransform="translate(${n((x / 100) * width)} ${n((y / 100) * height)}) scale(${n((rx / 100) * width)} ${n((ry / 100) * height)})">${stopTag(0, rgb, 1)}${stopTag(REACH, rgb, 0)}</radialGradient>`
    })
    const rects = gradient.spots.map(
      (_, i) => `<rect width="100%" height="100%" fill="url(#s${i})"/>`,
    )
    return `${open}<defs>${defs.join('')}</defs><rect width="100%" height="100%" fill="${gradient.base}"/>${rects.toReversed().join('')}</svg>\n`
  }
  const at = mixer(stops, smooth)
  const own = sorted(stops)
  const inside = own.flatMap(({ colour, at: place }, i) => {
    const { rgb, alpha } = readColour(colour)!
    const next = own[i + 1]
    // two colours at one place are a hard edge, so every stop is written as it is
    // close together they bend just as much, so there are never fewer than eight
    const parts = next ? Math.max(8, Math.ceil((next.at - place) / 2.5)) : 0
    const between =
      smooth && next
        ? Array.from({ length: next.at > place ? parts - 1 : 0 }, (_, k) => {
            const to = place + ((next.at - place) * (k + 1)) / parts
            const [r, g, b, a] = at(to / 100)
            return stopTag(to, [r, g, b], a)
          })
        : []
    return [stopTag(place, rgb, alpha), ...between]
  })
  let def: string
  if (kind === 'linear') {
    const turn = (angle * Math.PI) / 180
    const [sin, cos] = [Math.sin(turn), Math.cos(turn)]
    const half = (Math.abs(width * sin) + Math.abs(height * cos)) / 2
    def = `<linearGradient id="g" gradientUnits="userSpaceOnUse" x1="${n(width / 2 - sin * half)}" y1="${n(height / 2 + cos * half)}" x2="${n(width / 2 + sin * half)}" y2="${n(height / 2 - cos * half)}">${inside.join('')}</linearGradient>`
  } else {
    def = `<radialGradient id="g" gradientUnits="userSpaceOnUse" cx="${n(width / 2)}" cy="${n(height / 2)}" r="${n(Math.hypot(width, height) / 2)}">${inside.join('')}</radialGradient>`
  }
  return `${open}<defs>${def}</defs><rect width="100%" height="100%" fill="url(#g)"/></svg>\n`
}
