import type { Outline, Pen } from './shapes'

/** The less common shapes. Each is drawn as Office describes it, without its light and dark sides. */

type Point = [number, number]
const RAD = Math.PI / 180

/** A pen that knows where it is, for arcs that go on from there. */
class Hand {
  private x = 0
  private y = 0
  private readonly pen: Pen
  constructor(pen: Pen) {
    this.pen = pen
  }
  to(x: number, y: number) {
    this.pen.moveTo(x, y)
    ;[this.x, this.y] = [x, y]
    return this
  }
  line(...points: Point[]) {
    for (const [x, y] of points) {
      this.pen.lineTo(x, y)
      ;[this.x, this.y] = [x, y]
    }
    return this
  }
  curve(a: number, b: number, c: number, d: number, x: number, y: number) {
    this.pen.bezierCurveTo(a, b, c, d, x, y)
    ;[this.x, this.y] = [x, y]
    return this
  }
  /** Degrees, clockwise from the right, and how far it goes on. */
  arc(rx: number, ry: number, from: number, sweep: number) {
    const [cx, cy] = [this.x - rx * Math.cos(from * RAD), this.y - ry * Math.sin(from * RAD)]
    const end = from + sweep
    this.pen.ellipse(cx, cy, rx, ry, 0, from * RAD, end * RAD, sweep < 0)
    ;[this.x, this.y] = [cx + rx * Math.cos(end * RAD), cy + ry * Math.sin(end * RAD)]
    return this
  }
  close() {
    this.pen.closePath()
    return this
  }
}
const draw = (work: (hand: Hand) => void) => (pen: Pen) => work(new Hand(pen))
const poly = (...points: Point[]) =>
  draw((hand) =>
    hand
      .to(...points[0])
      .line(...points.slice(1))
      .close(),
  )
const oval = (hand: Hand, cx: number, cy: number, rx: number, ry: number) =>
  hand
    .to(cx + rx, cy)
    .arc(rx, ry, 0, 360)
    .close()

/** The same drawing turned over: left to right, top to bottom, or with its two sides swapped. */
export function turned(outline: Outline, how: 'x' | 'y' | 'swap', w: number, h: number): Outline {
  const at = (x: number, y: number): Point =>
    how === 'x' ? [w - x, y] : how === 'y' ? [x, h - y] : [y, x]
  const angle = (v: number) => (how === 'x' ? Math.PI - v : how === 'y' ? -v : Math.PI / 2 - v)
  const { text } = outline
  return {
    ...outline,
    draw: (pen) =>
      outline.draw({
        moveTo: (x, y) => pen.moveTo(...at(x, y)),
        lineTo: (x, y) => pen.lineTo(...at(x, y)),
        bezierCurveTo: (a, b, c, d, x, y) =>
          pen.bezierCurveTo(...at(a, b), ...at(c, d), ...at(x, y)),
        quadraticCurveTo: (a, b, x, y) => pen.quadraticCurveTo(...at(a, b), ...at(x, y)),
        ellipse: (x, y, rx, ry, _, from, to, back) => {
          const [a, b] = how === 'swap' ? [ry, rx] : [rx, ry]
          pen.ellipse(...at(x, y), a, b, 0, angle(from), angle(to), !back)
        },
        closePath: () => pen.closePath(),
      }),
    text:
      text &&
      (how === 'x'
        ? [1 - text[2], text[1], 1 - text[0], text[3]]
        : how === 'y'
          ? [text[0], 1 - text[3], text[2], 1 - text[1]]
          : [text[1], text[0], text[3], text[2]]),
  }
}

/** Radii and angles of the arcs of a cloud, on a field of 43200 by 43200. */
const CLOUD: [number, number, number, number][] = [
  [6753, 9190, -11429249, 7426832],
  [5333, 7267, -8646143, 5396714],
  [4365, 5945, -8748475, 5983381],
  [4857, 6595, -7859164, 7034504],
  [5333, 7273, -4722533, 6541615],
  [6775, 9220, -2776035, 7816140],
  [5785, 7867, 37501, 6842000],
  [6752, 9215, 1347096, 6910353],
  [7720, 10543, 3974558, 4542661],
  [4360, 5918, -16496525, 8804134],
  [4345, 5945, -14809710, 9151131],
]
const cloud = (w: number, h: number) => (hand: Hand) => {
  hand.to((3900 / 43200) * w, (14370 / 43200) * h)
  for (const [rx, ry, from, sweep] of CLOUD)
    hand.arc((rx / 43200) * w, (ry / 43200) * h, from / 60_000, sweep / 60_000)
  hand.close()
}

const STARS: Record<string, [count: number, adj: number]> = {
  star7: [7, 34_601],
  star10: [10, 42_533],
  star12: [12, 37_500],
  star16: [16, 37_500],
  star24: [24, 37_500],
  star32: [32, 37_500],
}
const SIDES: Record<string, number> = { heptagon: 7, decagon: 10, dodecagon: 12 }

export function moreShapes(
  name: string,
  w: number,
  h: number,
  given: Record<string, number>,
): Outline | undefined {
  const short = Math.min(w, h)
  const adj = (key: string, usual: number) => given[key] ?? usual
  const part = (key: string, usual: number) => (short * adj(key, usual)) / 100_000
  const across = (key: string, usual: number) => (w * adj(key, usual)) / 100_000
  const down = (key: string, usual: number) => (h * adj(key, usual)) / 100_000
  const [cx, cy] = [w / 2, h / 2]

  if (STARS[name]) {
    const [count, usual] = STARS[name]
    const inner = adj('adj', usual) / 50_000
    return {
      draw: poly(
        ...Array.from({ length: count * 2 }, (_, i): Point => {
          const at = -Math.PI / 2 + (i * Math.PI) / count
          const far = i % 2 ? inner : 1
          return [cx + Math.cos(at) * cx * far, cy + Math.sin(at) * cy * far]
        }),
      ),
      text: [0.5 - inner * 0.35, 0.5 - inner * 0.35, 0.5 + inner * 0.35, 0.5 + inner * 0.35],
    }
  }
  if (SIDES[name]) {
    const count = SIDES[name]
    // an even number of sides lies on one of them
    const from = count % 2 ? -Math.PI / 2 : -Math.PI / 2 + Math.PI / count
    const raw = Array.from({ length: count }, (_, i): Point => {
      const at = from + (i * 2 * Math.PI) / count
      return [Math.cos(at), Math.sin(at)]
    })
    const most = [0, 1].map((side) => [
      Math.min(...raw.map((p) => p[side])),
      Math.max(...raw.map((p) => p[side])),
    ])
    return {
      draw: poly(
        ...raw.map(([x, y]): Point => [
          ((x - most[0][0]) / (most[0][1] - most[0][0])) * w,
          ((y - most[1][0]) / (most[1][1] - most[1][0])) * h,
        ]),
      ),
      text: [0.14, 0.14, 0.86, 0.86],
    }
  }

  switch (name) {
    case 'cube': {
      const d = part('adj', 25_000)
      return {
        draw: draw((hand) => {
          hand
            .to(0, d)
            .line([d, 0], [w, 0], [w, h - d], [w - d, h], [0, h])
            .close()
          // the way back, or the place between would be taken for a hole
          hand
            .to(w, 0)
            .line([w - d, d], [0, d])
            .to(w - d, d)
            .line([w - d, h])
        }),
        text: [0, d / h, 1 - d / w, 1],
      }
    }
    case 'bevel': {
      const d = part('adj', 12_500)
      return {
        draw: draw((hand) => {
          hand.to(0, 0).line([w, 0], [w, h], [0, h]).close()
          hand
            .to(d, d)
            .line([w - d, d], [w - d, h - d], [d, h - d])
            .close()
          hand
            .to(0, 0)
            .line([d, d])
            .to(w, 0)
            .line([w - d, d])
          hand
            .to(w, h)
            .line([w - d, h - d])
            .to(0, h)
            .line([d, h - d])
        }),
        text: [d / w, d / h, 1 - d / w, 1 - d / h],
      }
    }
    case 'cloud':
      return { draw: draw(cloud(w, h)), text: [0.14, 0.15, 0.73, 0.8] }
    case 'cloudCallout': {
      const [x, y] = [cx + across('adj1', -20_833), cy + down('adj2', 62_500)]
      return {
        draw: draw((hand) => {
          cloud(w, h)(hand)
          const small = short * 0.03
          oval(hand, x, y, small, small)
          oval(hand, x + (cx - x) * 0.18, y + (cy - y) * 0.18, small * 1.7, small * 1.7)
          oval(hand, x + (cx - x) * 0.38, y + (cy - y) * 0.38, small * 2.6, small * 2.6)
        }),
        text: [0.14, 0.15, 0.73, 0.8],
      }
    }
    case 'flowChartDocument':
      return {
        draw: draw((hand) =>
          hand
            .to(0, 0)
            .line([w, 0], [w, h * 0.802])
            .curve(cx, h * 0.802, cx, h * 1.1075, 0, h * 0.934)
            .close(),
        ),
        text: [0, 0, 1, 0.8],
      }
    case 'flowChartMultidocument':
      return {
        draw: draw((hand) => {
          const sheet = (x: number, y: number) => {
            const [wide, high] = [w * 0.861, h * 0.79]
            hand
              .to(x, y)
              .line([x + wide, y], [x + wide, y + high * 0.94])
              .curve(x + wide / 2, y + high * 0.94, x + wide / 2, y + high * 1.12, x, y + high)
              .close()
          }
          sheet(w * 0.139, 0)
          sheet(w * 0.07, h * 0.085)
          sheet(0, h * 0.17)
        }),
        text: [0, 0.17, 0.86, 0.83],
      }
    case 'flowChartPredefinedProcess':
      return {
        draw: draw((hand) => {
          hand.to(0, 0).line([w, 0], [w, h], [0, h]).close()
          hand
            .to(w / 8, 0)
            .line([w / 8, h])
            .to((w * 7) / 8, 0)
            .line([(w * 7) / 8, h])
        }),
        text: [0.125, 0, 0.875, 1],
      }
    case 'flowChartInternalStorage':
      return {
        draw: draw((hand) => {
          hand.to(0, 0).line([w, 0], [w, h], [0, h]).close()
          hand
            .to(w / 8, 0)
            .line([w / 8, h])
            .to(0, h / 8)
            .line([w, h / 8])
        }),
        text: [0.125, 0.125, 1, 1],
      }
    case 'flowChartManualInput':
      return { draw: poly([0, h / 5], [w, 0], [w, h], [0, h]), text: [0, 0.2, 1, 1] }
    case 'flowChartPunchedCard':
      return { draw: poly([0, h / 5], [w / 5, 0], [w, 0], [w, h], [0, h]), text: [0, 0.2, 1, 1] }
    case 'flowChartPunchedTape':
      return {
        draw: draw((hand) =>
          hand
            .to(0, h / 10)
            .arc(w / 4, h / 10, 180, -180)
            .arc(w / 4, h / 10, 180, 180)
            .line([w, h * 0.9])
            .arc(w / 4, h / 10, 0, -180)
            .arc(w / 4, h / 10, 0, 180)
            .close(),
        ),
        text: [0, 0.2, 1, 0.8],
      }
    case 'flowChartDelay':
      return {
        draw: draw((hand) =>
          hand.to(0, 0).line([cx, 0]).arc(cx, cy, 270, 180).line([0, h]).close(),
        ),
        text: [0, 0.1464, 0.8536, 0.8536],
      }
    case 'flowChartDisplay':
      return {
        draw: draw((hand) =>
          hand
            .to(0, cy)
            .line([w / 6, 0], [(w * 5) / 6, 0])
            .arc(w / 6, cy, 270, 180)
            .line([w / 6, h])
            .close(),
        ),
        text: [1 / 6, 0, 5 / 6, 1],
      }
    case 'flowChartOnlineStorage':
      return {
        draw: draw((hand) =>
          hand
            .to(w / 6, 0)
            .line([w, 0])
            .arc(w / 6, cy, 270, -180)
            .line([w / 6, h])
            .arc(w / 6, cy, 90, 180)
            .close(),
        ),
        text: [1 / 6, 0, 5 / 6, 1],
      }
    case 'flowChartMagneticDrum':
      return {
        draw: draw((hand) => {
          hand
            .to(w / 6, 0)
            .line([(w * 5) / 6, 0])
            .arc(w / 6, cy, 270, 180)
            .line([w / 6, h])
            .arc(w / 6, cy, 90, 180)
            .close()
          hand.to((w * 5) / 6, h).arc(w / 6, cy, 90, 180)
        }),
        text: [1 / 6, 0, 2 / 3, 1],
      }
    case 'flowChartMagneticTape':
      return {
        draw: draw((hand) =>
          hand
            .to(cx, h)
            .arc(cx, cy, 90, 270)
            .arc(cx, cy, 0, 40)
            .line([w, h * 0.8214], [w, h])
            .close(),
        ),
        text: [0.1464, 0.1464, 0.8536, 0.8536],
      }
    case 'flowChartOr':
    case 'flowChartSummingJunction':
      return {
        draw: draw((hand) => {
          oval(hand, cx, cy, cx, cy)
          if (name === 'flowChartOr') hand.to(cx, 0).line([cx, h]).to(0, cy).line([w, cy])
          else {
            const [x, y] = [cx * Math.SQRT1_2, cy * Math.SQRT1_2]
            hand.to(cx - x, cy - y).line([cx + x, cy + y])
            hand.to(cx + x, cy - y).line([cx - x, cy + y])
          }
        }),
      }
    case 'flowChartCollate':
      return {
        draw: poly([0, 0], [w, 0], [cx, cy], [w, h], [0, h], [cx, cy]),
        text: [0.25, 0.25, 0.75, 0.75],
      }
    case 'flowChartSort':
      return {
        draw: draw((hand) => {
          hand.to(0, cy).line([cx, 0], [w, cy], [cx, h]).close().to(0, cy).line([w, cy])
        }),
        text: [0.25, 0.25, 0.75, 0.75],
      }
    case 'flowChartOfflineStorage':
      return {
        draw: draw((hand) => {
          hand.to(0, 0).line([w, 0], [cx, h]).close()
          hand.to(w * 0.4, h * 0.8).line([w * 0.6, h * 0.8])
        }),
        text: [0.25, 0, 0.75, 0.5],
      }
    case 'foldedCorner': {
      const d = part('adj', 16_667)
      return {
        draw: draw((hand) => {
          hand
            .to(0, 0)
            .line([w, 0], [w, h - d], [w - d, h], [0, h])
            .close()
          hand.to(w - d, h).line([w - d * 0.8, h - d * 0.8], [w, h - d])
        }),
        text: [0, 0, 1, 1 - d / h],
      }
    }
    case 'plaque': {
      const r = part('adj', 16_667)
      return {
        draw: draw((hand) =>
          hand
            .to(0, r)
            .arc(r, r, 90, -90)
            .line([w - r, 0])
            .arc(r, r, 180, -90)
            .line([w, h - r])
            .arc(r, r, 270, -90)
            .line([r, h])
            .arc(r, r, 0, -90)
            .close(),
        ),
        text: [(r * 0.7) / w, (r * 0.7) / h, 1 - (r * 0.7) / w, 1 - (r * 0.7) / h],
      }
    }
    case 'snipRoundRect': {
      const [r, d] = [part('adj1', 16_667), part('adj2', 16_667)]
      return {
        draw: draw((hand) =>
          hand
            .to(0, r)
            .arc(r, r, 180, 90)
            .line([w - d, 0], [w, d], [w, h], [0, h])
            .close(),
        ),
      }
    }
    case 'teardrop': {
      const far = adj('adj', 100_000) / 100_000
      const [x, y] = [cx + cx * far, cy - cy * far]
      return {
        draw: draw((hand) =>
          hand
            .to(0, cy)
            .arc(cx, cy, 180, 90)
            .curve((cx + x) / 2, 0, (cx + x) / 2, 0, x, y)
            .curve(w, (cy + y) / 2, w, (cy + y) / 2, w, cy)
            .arc(cx, cy, 0, 90)
            .arc(cx, cy, 90, 90)
            .close(),
        ),
        text: [0.1464, 0.1464, 0.8536, 0.8536],
      }
    }
    case 'halfFrame': {
      const [y, x] = [part('adj1', 33_333), part('adj2', 33_333)]
      return {
        draw: poly([0, 0], [w, 0], [w - (y * w) / h, y], [x, y], [x, h - (x * h) / w], [0, h]),
      }
    }
    case 'corner': {
      const [y, x] = [part('adj1', 50_000), part('adj2', 50_000)]
      return {
        draw: poly([0, 0], [x, 0], [x, h - y], [w, h - y], [w, h], [0, h]),
        text: [0, 1 - y / h, 1, 1],
      }
    }
    case 'diagStripe': {
      const share = adj('adj', 50_000) / 100_000
      return { draw: poly([0, h * share], [w * share, 0], [w, 0], [0, h]), text: [0, 0, 0.6, 0.6] }
    }
    case 'lightningBolt':
      return {
        draw: poly(
          ...(
            [
              [8472, 0],
              [12860, 6080],
              [11050, 6797],
              [16577, 12007],
              [14767, 12877],
              [21600, 21600],
              [10012, 14915],
              [12222, 13987],
              [5022, 9705],
              [7602, 8382],
              [0, 3890],
            ] as Point[]
          ).map(([x, y]): Point => [(x / 21600) * w, (y / 21600) * h]),
        ),
        text: [0.4, 0.3, 0.65, 0.65],
      }
    case 'sun': {
      const inner = 0.5 - adj('adj', 25_000) / 100_000
      return {
        draw: draw((hand) => {
          for (let i = 0; i < 8; i++) {
            const at = (i * Math.PI) / 4
            const [near, side] = [inner * 1.17, 0.21]
            hand
              .to(cx + Math.cos(at) * cx, cy + Math.sin(at) * cy)
              .line(
                [cx + Math.cos(at + side) * w * near, cy + Math.sin(at + side) * h * near],
                [cx + Math.cos(at - side) * w * near, cy + Math.sin(at - side) * h * near],
              )
              .close()
          }
          oval(hand, cx, cy, w * inner, h * inner)
        }),
        text: [0.33, 0.33, 0.67, 0.67],
      }
    }
    case 'moon': {
      const x = part('adj', 50_000)
      // the inner side is drawn so that it is thickest where it should be
      const inner = (x - w * 0.25) / 0.75
      return {
        draw: draw((hand) =>
          hand
            .to(w, h)
            .arc(w, cy, 90, 180)
            .curve(inner, h * 0.2, inner, h * 0.8, w, h)
            .close(),
        ),
        text: [0.15, 0.25, Math.max(0.3, x / w), 0.75],
      }
    }
    case 'smileyFace': {
      const y = (h * adj('adj', 4653)) / 100_000
      return {
        draw: draw((hand) => {
          oval(hand, cx, cy, cx, cy)
          oval(hand, w * 0.3426, h * 0.3426, w * 0.052, h * 0.052)
          oval(hand, w * 0.6574, h * 0.3426, w * 0.052, h * 0.052)
          hand
            .to(w * 0.2302, h * 0.7648 - y)
            .curve(
              w * 0.4,
              h * 0.7648 + y * 1.7,
              w * 0.6,
              h * 0.7648 + y * 1.7,
              w * 0.7698,
              h * 0.7648 - y,
            )
            .curve(
              w * 0.6,
              h * 0.7648 + y * 1.7,
              w * 0.4,
              h * 0.7648 + y * 1.7,
              w * 0.2302,
              h * 0.7648 - y,
            )
        }),
      }
    }
    case 'noSmoking': {
      const d = part('adj', 18_750)
      const [rx, ry] = [cx - d, cy - d]
      return {
        draw: draw((hand) => {
          oval(hand, cx, cy, cx, cy)
          // the two halves of the hole, with the bar between them
          const gap = Math.asin(Math.min(0.95, d / 2 / Math.min(rx, ry))) / RAD
          for (const from of [45 + gap, 225 + gap]) {
            const sweep = 180 - gap * 2
            hand
              .to(cx + rx * Math.cos(from * RAD), cy + ry * Math.sin(from * RAD))
              .arc(rx, ry, from, sweep)
              .close()
          }
        }),
        evenOdd: true,
        text: [0.1464, 0.1464, 0.8536, 0.8536],
      }
    }
    case 'blockArc': {
      const from = adj('adj1', 10_800_000) / 60_000
      const to = adj('adj2', 0) / 60_000
      const thick = part('adj3', 25_000)
      const sweep = (((to - from) % 360) + 360) % 360 || 360
      const [rx, ry] = [Math.max(0, cx - thick), Math.max(0, cy - thick)]
      return {
        draw: draw((hand) =>
          hand
            .to(cx + cx * Math.cos(from * RAD), cy + cy * Math.sin(from * RAD))
            .arc(cx, cy, from, sweep)
            .line([
              cx + rx * Math.cos((from + sweep) * RAD),
              cy + ry * Math.sin((from + sweep) * RAD),
            ])
            .arc(rx, ry, from + sweep, -sweep)
            .close(),
        ),
      }
    }
    case 'pieWedge':
      return { draw: draw((hand) => hand.to(0, h).arc(w, h, 180, 90).line([w, h]).close()) }
    case 'mathMinus': {
      const t = (h * adj('adj1', 23_520)) / 200_000
      const x = w * 0.1325
      return { draw: poly([x, cy - t], [w - x, cy - t], [w - x, cy + t], [x, cy + t]) }
    }
    case 'mathEqual':
    case 'mathNotEqual': {
      const t = (h * adj('adj1', 23_520)) / 100_000
      const gap = (h * adj(name === 'mathEqual' ? 'adj2' : 'adj3', 11_760)) / 200_000
      const x = w * 0.1325
      const bar = (hand: Hand, y: number) =>
        hand
          .to(x, y)
          .line([w - x, y], [w - x, y + t], [x, y + t])
          .close()
      return {
        draw: draw((hand) => {
          bar(hand, cy - gap - t)
          bar(hand, cy + gap)
          if (name === 'mathEqual') return
          const lean = Math.tan((adj('adj2', 6_600_000) / 60_000 - 90) * RAD)
          const top = (y: number) => cx - (y - cy) * lean
          hand
            .to(top(h * 0.08) - t / 2, h * 0.08)
            .line(
              [top(h * 0.08) + t / 2, h * 0.08],
              [top(h * 0.92) + t / 2, h * 0.92],
              [top(h * 0.92) - t / 2, h * 0.92],
            )
            .close()
        }),
      }
    }
    case 'mathMultiply': {
      const t = part('adj1', 23_520) / 2
      const [ux, uy] = [w / Math.hypot(w, h), h / Math.hypot(w, h)]
      const long = Math.hypot(w, h) * 0.3254
      const bar = (hand: Hand, sx: number, sy: number) => {
        const [ax, ay] = [ux * sx, uy * sy]
        hand
          .to(cx - ax * long - ay * t, cy - ay * long + ax * t)
          .line(
            [cx + ax * long - ay * t, cy + ay * long + ax * t],
            [cx + ax * long + ay * t, cy + ay * long - ax * t],
            [cx - ax * long + ay * t, cy - ay * long - ax * t],
          )
          .close()
      }
      return {
        draw: draw((hand) => {
          bar(hand, 1, 1)
          // the other way round, so that the middle is not taken for a hole
          bar(hand, -1, 1)
        }),
      }
    }
    case 'mathDivide': {
      const t = (h * adj('adj1', 23_520)) / 200_000
      const gap = (h * adj('adj2', 5880)) / 100_000
      const r = Math.min(w * 0.3675, (h * adj('adj3', 11_760)) / 100_000)
      const x = w * 0.1325
      return {
        draw: draw((hand) => {
          hand
            .to(x, cy - t)
            .line([w - x, cy - t], [w - x, cy + t], [x, cy + t])
            .close()
          oval(hand, cx, cy - t - gap - r, r, r)
          oval(hand, cx, cy + t + gap + r, r, r)
        }),
      }
    }
    case 'wave':
    case 'doubleWave': {
      const y = down('adj1', name === 'wave' ? 12_500 : 6250)
      const lean = across('adj2', 0)
      const [left, right] = [Math.max(0, -lean), Math.max(0, lean)]
      const count = name === 'wave' ? 1 : 2
      const wide = (w - left - right) / count
      const bend = (y * 10) / 3
      return {
        draw: draw((hand) => {
          hand.to(left, y)
          for (let i = 0; i < count; i++) {
            const x = left + i * wide
            hand.curve(x + wide / 3, y - bend, x + (wide * 2) / 3, y + bend, x + wide, y)
          }
          hand.line([w - left, h - y])
          for (let i = 0; i < count; i++) {
            const x = w - left - i * wide
            hand.curve(
              x - wide / 3,
              h - y + bend,
              x - (wide * 2) / 3,
              h - y - bend,
              x - wide,
              h - y,
            )
          }
          hand.close()
        }),
        text: [0, (y * 2) / h, 1, 1 - (y * 2) / h],
      }
    }
    case 'bracketPair':
    case 'bracePair': {
      const r = part('adj', name === 'bracketPair' ? 16_667 : 8333)
      return {
        draw: draw((hand) => {
          if (name === 'bracketPair') {
            hand.to(r, h).arc(r, r, 90, 90).line([0, r]).arc(r, r, 180, 90)
            hand
              .to(w - r, 0)
              .arc(r, r, 270, 90)
              .line([w, h - r])
              .arc(r, r, 0, 90)
            return
          }
          hand
            .to(r * 2, h)
            .arc(r, r, 90, 90)
            .line([r, cy + r])
            .arc(r, r, 0, -90)
          hand.arc(r, r, 90, -90).line([r, r]).arc(r, r, 180, 90)
          hand
            .to(w - r * 2, 0)
            .arc(r, r, 270, 90)
            .line([w - r, cy - r])
            .arc(r, r, 180, -90)
          hand
            .arc(r, r, 270, -90)
            .line([w - r, h - r])
            .arc(r, r, 0, 90)
        }),
        inside: draw((hand) =>
          hand
            .to(0, r)
            .arc(r, r, 180, 90)
            .line([w - r, 0])
            .arc(r, r, 270, 90)
            .line([w, h - r])
            .arc(r, r, 0, 90)
            .line([r, h])
            .arc(r, r, 90, 90)
            .close(),
        ),
        open: true,
        text: [(r * 0.6) / w, 0.03, 1 - (r * 0.6) / w, 0.97],
      }
    }
    case 'borderCallout1':
    case 'accentCallout1':
    case 'callout1':
    case 'accentBorderCallout1':
      return {
        draw: draw((hand) => {
          hand.to(0, 0).line([w, 0], [w, h], [0, h]).close()
          hand
            .to(across('adj2', -8333), down('adj1', 18_750))
            .line([across('adj4', -38_333), down('adj3', 112_500)])
        }),
      }
    case 'borderCallout2':
    case 'accentCallout2':
    case 'callout2':
    case 'accentBorderCallout2':
      return {
        draw: draw((hand) => {
          hand.to(0, 0).line([w, 0], [w, h], [0, h]).close()
          const points: Point[] = [
            [across('adj2', -8333), down('adj1', 18_750)],
            [across('adj4', -16_667), down('adj3', 18_750)],
            [across('adj6', -46_667), down('adj5', 112_500)],
          ]
          // back along itself, so that it encloses nothing that could be filled
          hand.to(...points[0]).line(points[1], points[2], points[1], points[0])
        }),
      }

    case 'borderCallout3':
    case 'accentCallout3':
    case 'callout3':
    case 'accentBorderCallout3':
      return {
        draw: draw((hand) => {
          hand.to(0, 0).line([w, 0], [w, h], [0, h]).close()
          const points: Point[] = [
            [across('adj2', -8333), down('adj1', 18_750)],
            [across('adj4', -16_667), down('adj3', 18_750)],
            [across('adj6', -16_667), down('adj5', 100_000)],
            [across('adj8', -8333), down('adj7', 112_963)],
          ]
          hand.to(...points[0]).line(...points.slice(1), points[2], points[1], points[0])
        }),
      }

    // ---- arrows
    case 'notchedRightArrow': {
      const [half, head] = [down('adj1', 50_000) / 2, part('adj2', 50_000)]
      const notch = (half * head) / cy
      return {
        draw: poly(
          [0, cy - half],
          [w - head, cy - half],
          [w - head, 0],
          [w, cy],
          [w - head, h],
          [w - head, cy + half],
          [0, cy + half],
          [notch, cy],
        ),
        text: [notch / w, 0.5 - half / h, 1, 0.5 + half / h],
      }
    }
    case 'stripedRightArrow': {
      const [half, head] = [down('adj1', 50_000) / 2, part('adj2', 50_000)]
      const s = short / 32
      return {
        draw: draw((hand) => {
          const bar = (x: number, wide: number) =>
            hand
              .to(x, cy - half)
              .line([x + wide, cy - half], [x + wide, cy + half], [x, cy + half])
              .close()
          bar(0, s)
          bar(s * 2, s * 2)
          hand
            .to(s * 5, cy - half)
            .line(
              [w - head, cy - half],
              [w - head, 0],
              [w, cy],
              [w - head, h],
              [w - head, cy + half],
              [s * 5, cy + half],
            )
            .close()
        }),
        text: [(s * 5) / w, 0.5 - half / h, 1, 0.5 + half / h],
      }
    }
    case 'bentArrow': {
      const [thick, side, head] = [part('adj1', 25_000), part('adj2', 25_000), part('adj3', 25_000)]
      const bend = Math.max(thick, Math.min(part('adj4', 43_750), w - head, h))
      const inner = Math.max(0, bend - thick)
      const top = side - thick / 2
      return {
        draw: draw((hand) =>
          hand
            .to(0, h)
            .line([0, top + bend])
            .arc(bend, bend, 180, 90)
            .line(
              [w - head, top],
              [w - head, 0],
              [w, side],
              [w - head, side * 2],
              [w - head, top + thick],
              [thick + inner, top + thick],
            )
            .arc(inner, inner, 270, -90)
            .line([thick, h])
            .close(),
        ),
      }
    }
    case 'uturnArrow': {
      const [thick, side, head] = [part('adj1', 25_000), part('adj2', 25_000), part('adj3', 25_000)]
      const end = down('adj5', 75_000)
      const right = w - side
      const outer = right + thick / 2
      const bend = Math.max(thick, Math.min(part('adj4', 43_750), outer / 2, end - head))
      const inner = Math.max(0, bend - thick)
      return {
        draw: draw((hand) =>
          hand
            .to(0, h)
            .line([0, bend])
            .arc(bend, bend, 180, 90)
            .line([outer - bend, 0])
            .arc(bend, bend, 270, 90)
            .line(
              [outer, end - head],
              [w, end - head],
              [right, end],
              [w - side * 2, end - head],
              [outer - thick, end - head],
              [outer - thick, thick + inner],
            )
            .arc(inner, inner, 0, -90)
            .line([thick + inner, thick])
            .arc(inner, inner, 270, -90)
            .line([thick, h])
            .close(),
        ),
      }
    }
    case 'bentUpArrow': {
      const [thick, side, head] = [part('adj1', 25_000), part('adj2', 25_000), part('adj3', 25_000)]
      const x = w - side
      return {
        draw: poly(
          [0, h - thick],
          [x - thick / 2, h - thick],
          [x - thick / 2, head],
          [w - side * 2, head],
          [x, 0],
          [w, head],
          [x + thick / 2, head],
          [x + thick / 2, h],
          [0, h],
        ),
        text: [0, 1 - thick / h, 1 - side / w, 1],
      }
    }
    case 'leftUpArrow': {
      const [thick, side, head] = [part('adj1', 25_000), part('adj2', 25_000), part('adj3', 25_000)]
      const [x, y, t] = [w - side, h - side, thick / 2]
      return {
        draw: poly(
          [0, y],
          [head, h - side * 2],
          [head, y - t],
          [x - t, y - t],
          [x - t, head],
          [w - side * 2, head],
          [x, 0],
          [w, head],
          [x + t, head],
          [x + t, y + t],
          [head, y + t],
          [head, h],
        ),
      }
    }
    case 'leftRightUpArrow': {
      const [thick, side, head] = [part('adj1', 25_000), part('adj2', 25_000), part('adj3', 25_000)]
      const [y, t] = [h - side, thick / 2]
      return {
        draw: poly(
          [0, y],
          [head, h - side * 2],
          [head, y - t],
          [cx - t, y - t],
          [cx - t, head],
          [cx - side, head],
          [cx, 0],
          [cx + side, head],
          [cx + t, head],
          [cx + t, y - t],
          [w - head, y - t],
          [w - head, h - side * 2],
          [w, y],
          [w - head, h],
          [w - head, y + t],
          [head, y + t],
          [head, h],
        ),
      }
    }
    case 'quadArrow': {
      const [t, side, head] = [part('adj1', 22_500) / 2, part('adj2', 22_500), part('adj3', 22_500)]
      return {
        draw: poly(
          [0, cy],
          [head, cy - side],
          [head, cy - t],
          [cx - t, cy - t],
          [cx - t, head],
          [cx - side, head],
          [cx, 0],
          [cx + side, head],
          [cx + t, head],
          [cx + t, cy - t],
          [w - head, cy - t],
          [w - head, cy - side],
          [w, cy],
          [w - head, cy + side],
          [w - head, cy + t],
          [cx + t, cy + t],
          [cx + t, h - head],
          [cx + side, h - head],
          [cx, h],
          [cx - side, h - head],
          [cx - t, h - head],
          [cx - t, cy + t],
          [head, cy + t],
          [head, cy + side],
        ),
        text: [0.2, 0.5 - t / h, 0.8, 0.5 + t / h],
      }
    }
    case 'rightArrowCallout': {
      const [t, side, head] = [part('adj1', 25_000) / 2, part('adj2', 25_000), part('adj3', 25_000)]
      const x = across('adj4', 64_977)
      return {
        draw: poly(
          [0, 0],
          [x, 0],
          [x, cy - t],
          [w - head, cy - t],
          [w - head, cy - side],
          [w, cy],
          [w - head, cy + side],
          [w - head, cy + t],
          [x, cy + t],
          [x, h],
          [0, h],
        ),
        text: [0, 0, x / w, 1],
      }
    }
    case 'leftArrowCallout':
      return turned(moreShapes('rightArrowCallout', w, h, given)!, 'x', w, h)
    case 'downArrowCallout':
      return turned(moreShapes('rightArrowCallout', h, w, given)!, 'swap', w, h)
    case 'upArrowCallout':
      return turned(moreShapes('downArrowCallout', w, h, given)!, 'y', w, h)
    case 'curvedRightArrow': {
      const [thick, side, head] = [part('adj1', 25_000), part('adj2', 50_000), part('adj3', 25_000)]
      const y = h - side / 2
      const bend = y - thick / 2
      return {
        draw: draw((hand) =>
          hand
            .to(w, 0)
            .curve(w * 0.35, 0, 0, bend * 0.25, 0, bend / 2)
            .line([0, bend / 2 + thick])
            .curve(0, bend * 0.8 + thick * 0.6, w * 0.3, y + thick * 0.4, w - head, y + thick / 2)
            .line([w - head, h], [w, y], [w - head, h - side], [w - head, y - thick / 2])
            .curve(
              w * 0.4,
              y - thick * 0.6,
              w * 0.1,
              bend * 0.85,
              w * 0.06,
              bend * 0.55 + thick * 0.4,
            )
            .curve(w * 0.15, thick + bend * 0.2, w * 0.5, thick, w, thick)
            .close(),
        ),
      }
    }
    case 'curvedLeftArrow':
      return turned(moreShapes('curvedRightArrow', w, h, given)!, 'x', w, h)
    case 'curvedDownArrow':
      return turned(moreShapes('curvedRightArrow', h, w, given)!, 'swap', w, h)
    case 'curvedUpArrow':
      return turned(moreShapes('curvedDownArrow', w, h, given)!, 'y', w, h)
    case 'ribbon2': {
      const [y, x] = [down('adj1', 16_667), across('adj2', 50_000) / 2]
      const [l, r] = [cx - x, cx + x]
      const fold = w / 8
      return {
        draw: draw((hand) => {
          hand
            .to(0, y)
            .line([l + fold, y], [l + fold, h], [0, h], [fold, (h + y) / 2])
            .close()
          hand
            .to(w, y)
            .line([w - fold, (h + y) / 2], [w, h], [r - fold, h], [r - fold, y])
            .close()
          hand
            .to(l, 0)
            .line([r, 0], [r, h - y], [l, h - y])
            .close()
        }),
        text: [l / w, 0, r / w, 1 - y / h],
      }
    }
    case 'ribbon':
      return turned(moreShapes('ribbon2', w, h, given)!, 'y', w, h)
    case 'lineInv':
      return { draw: draw((hand) => hand.to(0, h).line([w, 0])), open: true }
    default:
      return undefined
  }
}
