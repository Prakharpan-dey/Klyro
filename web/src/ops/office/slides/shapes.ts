import { moreShapes } from './moreShapes'
import { all, find, int, type Node } from './xml'

export type Point = [number, number]

/** What a shape is drawn on; a canvas path has all of it. */
export interface Pen {
  moveTo(x: number, y: number): void
  lineTo(x: number, y: number): void
  bezierCurveTo(a: number, b: number, c: number, d: number, x: number, y: number): void
  quadraticCurveTo(a: number, b: number, x: number, y: number): void
  ellipse(
    x: number,
    y: number,
    rx: number,
    ry: number,
    turn: number,
    from: number,
    to: number,
    back?: boolean,
  ): void
  closePath(): void
}

export interface Outline {
  draw: (pen: Pen) => void
  /** lines and brackets have no inside */
  open?: boolean
  /** what is filled of an open one */
  inside?: (pen: Pen) => void
  /** a hole is cut where two of its lines go round the same place */
  evenOdd?: boolean
  /** for lines that are not straight: where they come from at their start, and at their end */
  tips?: [Point, Point]
  /** where text goes, as shares of the box: left, top, right, bottom */
  text?: [number, number, number, number]
}

const HALF = Math.PI / 2

const through = (points: Point[]) => (pen: Pen) => {
  points.forEach(([x, y], i) => (i ? pen.lineTo(x, y) : pen.moveTo(x, y)))
  pen.closePath()
}
/** Corners of a regular shape or a star, spread over the whole box. */
const around = (w: number, h: number, count: number, inner?: number): Point[] => {
  const total = inner === undefined ? count : count * 2
  const raw = Array.from({ length: total }, (_, i): Point => {
    const far = inner !== undefined && i % 2 ? inner : 1
    const at = -HALF + (i * 2 * Math.PI) / total
    return [Math.cos(at) * far, Math.sin(at) * far]
  })
  const [xs, ys] = [raw.map(([x]) => x), raw.map(([, y]) => y)]
  const [left, top] = [Math.min(...xs), Math.min(...ys)]
  const [wide, high] = [Math.max(...xs) - left, Math.max(...ys) - top]
  return raw.map(([x, y]) => [((x - left) / wide) * w, ((y - top) / high) * h])
}

/** `corners` from the top left on, clockwise; negative ones are cut off straight. */
const box = (w: number, h: number, corners: number[]) => (pen: Pen) => {
  const [a, b, c, d] = corners
  const most = Math.min(w, h) / 2
  const [ra, rb, rc, rd] = [a, b, c, d].map((r) => Math.min(Math.abs(r), most))
  const turn = (r: number, given: number, x: number, y: number, from: number, to: Point) => {
    if (!r) return
    if (given < 0) pen.lineTo(...to)
    else pen.ellipse(x, y, r, r, 0, from, from + HALF)
  }
  pen.moveTo(ra, 0)
  pen.lineTo(w - rb, 0)
  turn(rb, b, w - rb, rb, -HALF, [w, rb])
  pen.lineTo(w, h - rc)
  turn(rc, c, w - rc, h - rc, 0, [w - rc, h])
  pen.lineTo(rd, h)
  turn(rd, d, rd, h - rd, HALF, [0, h - rd])
  pen.lineTo(0, ra)
  turn(ra, a, ra, ra, Math.PI, [ra, 0])
  pen.closePath()
}
const oval = (pen: Pen, w: number, h: number) => {
  pen.moveTo(w, h / 2)
  pen.ellipse(w / 2, h / 2, w / 2, h / 2, 0, 0, Math.PI * 2)
  pen.closePath()
}

/** An arrow to the right, turned to where it should point. */
function arrow(
  w: number,
  h: number,
  to: 'right' | 'left' | 'up' | 'down',
  a1: number,
  a2: number,
  both = false,
): Outline {
  const lying = to === 'right' || to === 'left'
  const [long, wide] = lying ? [w, h] : [h, w]
  const head = Math.min(long / (both ? 2 : 1), (Math.min(w, h) * a2) / 100_000)
  const half = (wide * a1) / 200_000
  const middle = wide / 2
  const points: Point[] = both
    ? [
        [0, middle],
        [head, 0],
        [head, middle - half],
        [long - head, middle - half],
        [long - head, 0],
        [long, middle],
        [long - head, wide],
        [long - head, middle + half],
        [head, middle + half],
        [head, wide],
      ]
    : [
        [0, middle - half],
        [long - head, middle - half],
        [long - head, 0],
        [long, middle],
        [long - head, wide],
        [long - head, middle + half],
        [0, middle + half],
      ]
  const turned = points.map(([x, y]): Point => {
    const along = to === 'left' || to === 'up' ? long - x : x
    return lying ? [along, y] : [y, along]
  })
  const side = 0.5 - a1 / 200_000
  // into the head as far as it is still as wide as the shaft
  const tip = both ? 0 : (head * (1 - a1 / 100_000)) / long
  const back = to === 'left' || to === 'up'
  return {
    draw: through(turned),
    text: lying
      ? [back ? tip : 0, side, back ? 1 : 1 - tip, 1 - side]
      : [side, back ? tip : 0, 1 - side, back ? 1 : 1 - tip],
  }
}

/** Nothing for a name that is not known; it is then drawn as its box. */
export function presetShape(
  name: string,
  w: number,
  h: number,
  given: Record<string, number>,
): Outline | undefined {
  const short = Math.min(w, h)
  const adj = (key: string, usual: number) => given[key] ?? usual
  const part = (key: string, usual: number) => (short * adj(key, usual)) / 100_000
  switch (name) {
    case 'rect':
    case 'flowChartProcess':
    case 'actionButtonBlank':
      return { draw: box(w, h, [0, 0, 0, 0]) }
    case 'roundRect':
    case 'flowChartAlternateProcess': {
      const r = part('adj', 16_667)
      const inset = (r * 0.29) / Math.max(1, w)
      return {
        draw: box(w, h, [r, r, r, r]),
        text: [inset, (r * 0.29) / Math.max(1, h), 1 - inset, 1 - (r * 0.29) / Math.max(1, h)],
      }
    }
    case 'round1Rect':
      return { draw: box(w, h, [0, part('adj', 16_667), 0, 0]) }
    case 'round2SameRect': {
      const [a, b] = [part('adj1', 16_667), part('adj2', 0)]
      return { draw: box(w, h, [a, a, b, b]) }
    }
    case 'round2DiagRect': {
      const [a, b] = [part('adj1', 16_667), part('adj2', 0)]
      return { draw: box(w, h, [a, b, a, b]) }
    }
    case 'snip1Rect':
      return { draw: box(w, h, [0, -part('adj', 16_667), 0, 0]) }
    case 'snip2SameRect': {
      const [a, b] = [part('adj1', 16_667), part('adj2', 0)]
      return { draw: box(w, h, [-a, -a, -b, -b]) }
    }
    case 'snip2DiagRect': {
      const [a, b] = [part('adj1', 0), part('adj2', 16_667)]
      return { draw: box(w, h, [-a, -b, -a, -b]) }
    }
    case 'flowChartTerminator':
      return { draw: box(w, h, [short / 2, short / 2, short / 2, short / 2]) }
    case 'ellipse':
    case 'flowChartConnector':
      return { draw: (pen) => oval(pen, w, h), text: [0.1464, 0.1464, 0.8536, 0.8536] }
    case 'donut': {
      const thick = part('adj', 25_000)
      return {
        draw: (pen) => {
          oval(pen, w, h)
          pen.moveTo(w - thick, h / 2)
          pen.ellipse(
            w / 2,
            h / 2,
            Math.max(0, w / 2 - thick),
            Math.max(0, h / 2 - thick),
            0,
            0,
            Math.PI * 2,
          )
          pen.closePath()
        },
        evenOdd: true,
        text: [0.1464, 0.1464, 0.8536, 0.8536],
      }
    }
    case 'frame': {
      const t = part('adj1', 12_500)
      return {
        draw: (pen) => {
          box(w, h, [0, 0, 0, 0])(pen)
          through([
            [t, t],
            [t, h - t],
            [w - t, h - t],
            [w - t, t],
          ])(pen)
        },
        evenOdd: true,
        text: [t / w, t / h, 1 - t / w, 1 - t / h],
      }
    }
    case 'triangle':
    case 'flowChartExtract': {
      const x = (w * adj('adj', 50_000)) / 100_000
      return {
        draw: through([
          [x, 0],
          [w, h],
          [0, h],
        ]),
        text: [x / w / 2, 0.5, (x / w + 1) / 2, 1],
      }
    }
    case 'flowChartMerge':
      return {
        draw: through([
          [0, 0],
          [w, 0],
          [w / 2, h],
        ]),
        text: [0.25, 0, 0.75, 0.5],
      }
    case 'rtTriangle':
      return {
        draw: through([
          [0, 0],
          [w, h],
          [0, h],
        ]),
        text: [1 / 12, 7 / 12, 7 / 12, 11 / 12],
      }
    case 'diamond':
    case 'flowChartDecision':
      return {
        draw: through([
          [w / 2, 0],
          [w, h / 2],
          [w / 2, h],
          [0, h / 2],
        ]),
        text: [0.25, 0.25, 0.75, 0.75],
      }
    case 'parallelogram':
    case 'flowChartInputOutput': {
      const x = name === 'parallelogram' ? part('adj', 25_000) : w / 5
      return {
        draw: through([
          [x, 0],
          [w, 0],
          [w - x, h],
          [0, h],
        ]),
        text: [0.15, 0.1, 0.85, 0.9],
      }
    }
    case 'trapezoid': {
      const x = part('adj', 25_000)
      return {
        draw: through([
          [x, 0],
          [w - x, 0],
          [w, h],
          [0, h],
        ]),
        text: [0.15, 0.15, 0.85, 1],
      }
    }
    case 'flowChartManualOperation':
      return {
        draw: through([
          [0, 0],
          [w, 0],
          [w * 0.8, h],
          [w * 0.2, h],
        ]),
        text: [0.2, 0, 0.8, 1],
      }
    case 'pentagon':
      return { draw: through(around(w, h, 5)), text: [0.15, 0.25, 0.85, 1] }
    case 'hexagon':
    case 'flowChartPreparation': {
      const x = name === 'hexagon' ? part('adj', 25_000) : w / 5
      return {
        draw: through([
          [x, 0],
          [w - x, 0],
          [w, h / 2],
          [w - x, h],
          [x, h],
          [0, h / 2],
        ]),
        text: [0.12, 0.12, 0.88, 0.88],
      }
    }
    case 'octagon': {
      const c = -part('adj', 29_289)
      return { draw: box(w, h, [c, c, c, c]), text: [0.1, 0.1, 0.9, 0.9] }
    }
    case 'homePlate':
    case 'flowChartOffpageConnector': {
      if (name !== 'homePlate')
        return {
          draw: through([
            [0, 0],
            [w, 0],
            [w, h * 0.8],
            [w / 2, h],
            [0, h * 0.8],
          ]),
          text: [0, 0, 1, 0.8],
        }
      const x = part('adj', 50_000)
      return {
        draw: through([
          [0, 0],
          [w - x, 0],
          [w, h / 2],
          [w - x, h],
          [0, h],
        ]),
        text: [0, 0, 1 - x / w / 2, 1],
      }
    }
    case 'chevron': {
      const x = part('adj', 50_000)
      return {
        draw: through([
          [0, 0],
          [w - x, 0],
          [w, h / 2],
          [w - x, h],
          [0, h],
          [x, h / 2],
        ]),
        text: [x / w, 0, 1 - x / w, 1],
      }
    }
    case 'plus':
    case 'mathPlus': {
      if (name === 'mathPlus') {
        const t = (short * adj('adj1', 23_520)) / 200_000
        const [x, y, m, n] = [w / 2, h / 2, w * 0.3675, h * 0.3675]
        return {
          draw: through([
            [x - t, y - n],
            [x + t, y - n],
            [x + t, y - t],
            [x + m, y - t],
            [x + m, y + t],
            [x + t, y + t],
            [x + t, y + n],
            [x - t, y + n],
            [x - t, y + t],
            [x - m, y + t],
            [x - m, y - t],
            [x - t, y - t],
          ]),
        }
      }
      const t = part('adj', 25_000)
      return {
        draw: through([
          [t, 0],
          [w - t, 0],
          [w - t, t],
          [w, t],
          [w, h - t],
          [w - t, h - t],
          [w - t, h],
          [t, h],
          [t, h - t],
          [0, h - t],
          [0, t],
          [t, t],
        ]),
      }
    }
    case 'star4':
      return {
        draw: through(around(w, h, 4, adj('adj', 12_500) / 50_000)),
        text: [0.35, 0.35, 0.65, 0.65],
      }
    case 'star5':
      return {
        draw: through(around(w, h, 5, adj('adj', 19_098) / 50_000)),
        text: [0.31, 0.38, 0.69, 0.76],
      }
    case 'star6':
      return {
        draw: through(around(w, h, 6, adj('adj', 28_868) / 50_000)),
        text: [0.2, 0.25, 0.8, 0.75],
      }
    case 'star8':
      return {
        draw: through(around(w, h, 8, adj('adj', 37_500) / 50_000)),
        text: [0.2, 0.2, 0.8, 0.8],
      }
    case 'rightArrow':
    case 'leftArrow':
    case 'upArrow':
    case 'downArrow':
      return arrow(
        w,
        h,
        name.replace('Arrow', '') as 'right',
        adj('adj1', 50_000),
        adj('adj2', 50_000),
      )
    case 'leftRightArrow':
      return arrow(w, h, 'right', adj('adj1', 50_000), adj('adj2', 50_000), true)
    case 'upDownArrow':
      return arrow(w, h, 'down', adj('adj1', 50_000), adj('adj2', 50_000), true)
    case 'wedgeRectCallout':
    case 'wedgeRoundRectCallout':
    case 'wedgeEllipseCallout': {
      const [x, y] = [
        w / 2 + (w * adj('adj1', -20_833)) / 1e5,
        h / 2 + (h * adj('adj2', 62_500)) / 1e5,
      ]
      const r = name === 'wedgeRoundRectCallout' ? part('adj3', 16_667) : 0
      const [dx, dy] = [(x - w / 2) / w, (y - h / 2) / h]
      if (name === 'wedgeEllipseCallout') {
        const to = Math.atan2(dy, dx)
        const gap = 0.2
        return {
          draw: (pen) => {
            pen.moveTo(x, y)
            pen.ellipse(w / 2, h / 2, w / 2, h / 2, 0, to + gap, to - gap + Math.PI * 2)
            pen.closePath()
          },
          text: [0.1464, 0.1464, 0.8536, 0.8536],
        }
      }
      // the tail leaves the side it points away from, nearer to the corner it leans to
      const flat = Math.abs(dy) > Math.abs(dx)
      const [one, two] = (flat ? dx : dy) > 0 ? [7 / 12, 10 / 12] : [2 / 12, 5 / 12]
      const side = flat ? (dy > 0 ? 2 : 0) : dx > 0 ? 1 : 3
      return {
        draw: (pen) => {
          const tail = (from: Point, to: Point, which: number) => {
            if (which !== side) return
            pen.lineTo(...from)
            pen.lineTo(x, y)
            pen.lineTo(...to)
          }
          pen.moveTo(r, 0)
          tail([w * one, 0], [w * two, 0], 0)
          pen.lineTo(w - r, 0)
          if (r) pen.ellipse(w - r, r, r, r, 0, -HALF, 0)
          tail([w, h * one], [w, h * two], 1)
          pen.lineTo(w, h - r)
          if (r) pen.ellipse(w - r, h - r, r, r, 0, 0, HALF)
          tail([w * two, h], [w * one, h], 2)
          pen.lineTo(r, h)
          if (r) pen.ellipse(r, h - r, r, r, 0, HALF, Math.PI)
          tail([0, h * two], [0, h * one], 3)
          pen.lineTo(0, r)
          if (r) pen.ellipse(r, r, r, r, 0, Math.PI, Math.PI + HALF)
          pen.closePath()
        },
      }
    }
    case 'pie':
    case 'chord':
    case 'arc': {
      const at = (key: string, usual: number) => (adj(key, usual) / 60_000 / 180) * Math.PI
      const [first, second] = {
        pie: [0, 16_200_000],
        chord: [2_700_000, 16_200_000],
        arc: [16_200_000, 0],
      }[name]
      const [from, end] = [at('adj1', first), at('adj2', second)]
      const to = end <= from ? end + Math.PI * 2 : end
      const along = (middle: boolean, closed: boolean) => (pen: Pen) => {
        if (middle) pen.moveTo(w / 2, h / 2)
        else pen.moveTo(w / 2 + (Math.cos(from) * w) / 2, h / 2 + (Math.sin(from) * h) / 2)
        pen.ellipse(w / 2, h / 2, w / 2, h / 2, 0, from, to)
        if (closed) pen.closePath()
      }
      if (name === 'arc')
        return { draw: along(false, false), inside: along(true, true), open: true }
      return { draw: along(name === 'pie', true) }
    }
    case 'can':
    case 'flowChartMagneticDisk': {
      const y = name === 'can' ? part('adj', 25_000) / 2 : h / 6
      return {
        draw: (pen) => {
          pen.moveTo(0, y)
          pen.ellipse(w / 2, y, w / 2, y, 0, Math.PI, Math.PI * 2)
          pen.lineTo(w, h - y)
          pen.ellipse(w / 2, h - y, w / 2, y, 0, 0, Math.PI)
          pen.closePath()
        },
        text: [0, (y * 2) / h, 1, 1],
      }
    }
    case 'heart':
      return {
        draw: (pen) => {
          pen.moveTo(w / 2, h / 4)
          pen.bezierCurveTo((w * 17) / 24, -h / 3, (w * 73) / 48, h / 4, w / 2, h)
          pen.bezierCurveTo((-w * 25) / 48, h / 4, (w * 7) / 24, -h / 3, w / 2, h / 4)
          pen.closePath()
        },
        text: [1 / 6, 1 / 4, 5 / 6, 2 / 3],
      }
    case 'line':
    case 'straightConnector1':
      return {
        draw: (pen) => {
          pen.moveTo(0, 0)
          pen.lineTo(w, h)
        },
        open: true,
      }
    case 'bentConnector2':
    case 'bentConnector3':
    case 'bentConnector4':
    case 'bentConnector5':
    case 'curvedConnector2':
    case 'curvedConnector3':
    case 'curvedConnector4':
    case 'curvedConnector5': {
      const x1 = (w * adj('adj1', 50_000)) / 100_000
      const y2 = (h * adj('adj2', 50_000)) / 100_000
      const x3 = (w * adj('adj3', 50_000)) / 100_000
      const corners: Record<string, Point[]> = {
        2: [[w, 0]],
        3: [
          [x1, 0],
          [x1, h],
        ],
        4: [
          [x1, 0],
          [x1, y2],
          [w, y2],
        ],
        5: [
          [x1, 0],
          [x1, y2],
          [x3, y2],
          [x3, h],
        ],
      }
      const points: Point[] = [[0, 0], ...corners[name.at(-1)!], [w, h]]
      const middle = (i: number): Point => [
        (points[i][0] + points[i + 1][0]) / 2,
        (points[i][1] + points[i + 1][1]) / 2,
      ]
      return {
        draw: (pen) => {
          pen.moveTo(0, 0)
          if (name.startsWith('bent')) points.slice(1).forEach((p) => pen.lineTo(...p))
          else {
            // from the middle of one side to the middle of the next, round the corner between
            for (let i = 1; i < points.length - 1; i++) {
              const last = i === points.length - 2
              pen.quadraticCurveTo(...points[i], ...(last ? points[i + 1] : middle(i)))
            }
          }
        },
        open: true,
        tips: [points[1], points.at(-2)!],
      }
    }
    case 'leftBracket':
    case 'rightBracket':
    case 'leftBrace':
    case 'rightBrace': {
      const flip = name.startsWith('right')
      const curve = name.endsWith('Brace')
      const r = Math.min(h / (curve ? 4 : 2), part(curve ? 'adj1' : 'adj', 8_333))
      const middle = (h * adj('adj2', 50_000)) / 100_000
      const X = (x: number) => (flip ? w - x : x)
      return {
        draw: (pen) => {
          const x = curve ? w / 2 : 0
          pen.moveTo(X(w), 0)
          pen.quadraticCurveTo(X(x), 0, X(x), r)
          if (curve) {
            pen.lineTo(X(x), middle - r)
            pen.quadraticCurveTo(X(x), middle, X(0), middle)
            pen.quadraticCurveTo(X(x), middle, X(x), middle + r)
          }
          pen.lineTo(X(x), h - r)
          pen.quadraticCurveTo(X(x), h, X(w), h)
        },
        text: curve
          ? flip
            ? [0, 0.02, 0.354, 0.98]
            : [0.646, 0.02, 1, 0.98]
          : flip
            ? [0, 0.02, 0.707, 0.98]
            : [0.293, 0.02, 1, 0.98],
      }
    }
    default:
      return moreShapes(name, w, h, given)
  }
}

/** Shapes drawn by hand: points, some of them worked out by small sums. */
export function customShape(node: Node, w: number, h: number): Outline {
  const short = Math.min(w, h)
  const known: Record<string, number> = {
    w,
    h,
    l: 0,
    t: 0,
    r: w,
    b: h,
    hc: w / 2,
    vc: h / 2,
    ss: short,
    ls: Math.max(w, h),
    cd2: 10_800_000,
    cd4: 5_400_000,
    cd8: 2_700_000,
    '3cd4': 16_200_000,
  }
  for (const by of [2, 3, 4, 5, 6, 8, 10, 12, 16, 32]) {
    known[`wd${by}`] = w / by
    known[`hd${by}`] = h / by
    known[`ssd${by}`] = short / by
  }
  const value = (text: string | undefined) => known[text ?? ''] ?? int(text)
  const angle = (v: number) => (v / 60_000 / 180) * Math.PI
  for (const guide of [...all(find(node, 'avLst'), 'gd'), ...all(find(node, 'gdLst'), 'gd')]) {
    const [how, ...rest] = (guide.attrs.fmla ?? '').trim().split(/\s+/)
    const [x, y, z] = rest.map(value)
    const sums: Record<string, () => number> = {
      val: () => x,
      '*/': () => (z ? (x * y) / z : 0),
      '+-': () => x + y - z,
      '+/': () => (z ? (x + y) / z : 0),
      '?:': () => (x > 0 ? y : z),
      abs: () => Math.abs(x),
      sqrt: () => Math.sqrt(Math.max(0, x)),
      max: () => Math.max(x, y),
      min: () => Math.min(x, y),
      pin: () => (y < x ? x : y > z ? z : y),
      mod: () => Math.hypot(x, y, z),
      sin: () => x * Math.sin(angle(y)),
      cos: () => x * Math.cos(angle(y)),
      tan: () => x * Math.tan(angle(y)),
      at2: () => (Math.atan2(y, x) * 180 * 60_000) / Math.PI,
      cat2: () => x * Math.cos(Math.atan2(z, y)),
      sat2: () => x * Math.sin(Math.atan2(z, y)),
    }
    known[guide.attrs.name] = sums[how]?.() ?? 0
  }
  const paths = all(find(node, 'pathLst'), 'path')
  return {
    draw: (pen) => {
      for (const path of paths) {
        const sx = int(path.attrs.w) ? w / int(path.attrs.w) : 1
        const sy = int(path.attrs.h) ? h / int(path.attrs.h) : 1
        let at: Point = [0, 0]
        for (const step of path.children) {
          const points = all(step, 'pt').map(({ attrs }): Point => [
            value(attrs.x) * sx,
            value(attrs.y) * sy,
          ])
          if (step.name === 'close') pen.closePath()
          else if (step.name === 'moveTo' && points[0]) pen.moveTo(...points[0])
          else if (step.name === 'lnTo' && points[0]) pen.lineTo(...points[0])
          else if (step.name === 'cubicBezTo' && points.length > 2)
            pen.bezierCurveTo(...points[0], ...points[1], ...points[2])
          else if (step.name === 'quadBezTo' && points.length > 1)
            pen.quadraticCurveTo(...points[0], ...points[1])
          else if (step.name === 'arcTo') {
            const [rx, ry] = [value(step.attrs.wR) * sx, value(step.attrs.hR) * sy]
            const from = angle(value(step.attrs.stAng))
            const sweep = angle(value(step.attrs.swAng))
            const [cx, cy] = [at[0] - rx * Math.cos(from), at[1] - ry * Math.sin(from)]
            pen.ellipse(cx, cy, Math.abs(rx), Math.abs(ry), 0, from, from + sweep, sweep < 0)
            at = [cx + rx * Math.cos(from + sweep), cy + ry * Math.sin(from + sweep)]
            continue
          }
          at = points.at(-1) ?? at
        }
      }
    },
    open: paths.length > 0 && paths.every(({ attrs }) => attrs.fill === 'none'),
  }
}
