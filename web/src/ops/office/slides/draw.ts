import { createCanvas, type Context } from '../../image/engine/pipeline'
import { colourIn, css, readColour, readPalette, type Palette, type Rgba } from './colour'
import { customShape, presetShape, type Outline, type Point } from './shapes'
import { drawBody, EMU, layLines, linesHeight, readBody, type Fonts, type Placed } from './text'
import { cellStyle, tableStyle } from './tableStyle'
import { all, find, int, readTree, yes, type Node } from './xml'

type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D

/** One XML part of the file and what it points to. */
interface Part {
  path: string
  tree: Node
  links: Record<string, { target: string; type: string }>
}

/** What a slide is made of, from the most general to its own. */
interface Setting {
  slide: Part
  layout?: Part
  master?: Part
  palette: Palette
  fonts: Fonts
  theme?: Part
  /** counted from the front, as a reader does */
  number: number
  /** as it is printed on the slide */
  printed: number
}

export interface Deck {
  width: number
  height: number
  /** in the order they are shown */
  slides: { path: string; hidden: boolean }[]
  /** the number the first one carries */
  first: number
}

export interface Picture {
  draw: CanvasImageSource
  width: number
  height: number
}

const clean = (path: string) => {
  const out: string[] = []
  for (const part of path.split('/')) {
    if (part === '..') out.pop()
    else if (part && part !== '.') out.push(part)
  }
  return out.join('/')
}

const lookAt = (node: Node | undefined): Node | undefined => {
  const [holder] = [
    find(node, 'nvSpPr') ??
      find(node, 'nvPicPr') ??
      find(node, 'nvGraphicFramePr') ??
      find(node, 'nvCxnSpPr'),
  ]
  return find(holder, 'nvPr', 'ph')
}

/** Shapes of a tree. What only newer programs know has a plainer one beside it, which is taken. */
function shapesOf(tree: Node | undefined): Node[] {
  return (tree?.children ?? []).flatMap((node) => {
    if (node.name !== 'AlternateContent') return [node]
    const plain = shapesOf(find(node, 'Fallback'))
    return plain.length ? plain : shapesOf(find(node, 'Choice'))
  })
}

/** Numbers and dates that PowerPoint fills in anew each time. */
const fieldOf = (printed: number) => (type: string, language?: string) => {
  if (type === 'slidenum') return String(printed)
  if (!/^datetime/.test(type)) return undefined
  const styles: Record<string, Intl.DateTimeFormatOptions> = {
    datetime2: { dateStyle: 'full' },
    datetime3: { dateStyle: 'long' },
    datetime4: { dateStyle: 'long' },
    datetime10: { timeStyle: 'short' },
    datetime11: { timeStyle: 'medium' },
    datetime12: { timeStyle: 'short' },
    datetime13: { timeStyle: 'medium' },
  }
  const style = styles[type] ?? { year: 'numeric', month: 'numeric', day: 'numeric' }
  try {
    return new Date().toLocaleString(language, style)
  } catch {
    return new Date().toLocaleString('en', style)
  }
}

/** Where a shape lies, once the groups around it are worked in. */
interface Spot {
  /** its middle */
  x: number
  y: number
  w: number
  h: number
  turn: number
  flipX: boolean
  flipY: boolean
}
/** What a group does to the places inside of it: only to places, never to letters and lines. */
type Within = (spot: Spot) => Spot
const asIs: Within = (spot) => spot

function spotOf(place: Node | undefined): Spot {
  const at = (name: string, key: string) => int(find(place, name)?.attrs[key]) / EMU
  const [w, h] = [at('ext', 'cx'), at('ext', 'cy')]
  return {
    x: at('off', 'x') + w / 2,
    y: at('off', 'y') + h / 2,
    w,
    h,
    turn: int(place?.attrs.rot) / 60_000,
    flipX: yes(place?.attrs.flipH),
    flipY: yes(place?.attrs.flipV),
  }
}

export class SlideReader {
  /** things that could not be drawn, by slide */
  readonly missing = new Map<string, Set<number>>()
  private known = new Map<string, Part>()
  private pictures = new Map<string, Promise<Picture | undefined>>()

  private readonly texts: Map<string, string>
  private readonly openPicture: (path: string) => Promise<Picture | undefined>

  constructor(
    texts: Map<string, string>,
    openPicture: (path: string) => Promise<Picture | undefined>,
  ) {
    this.texts = texts
    this.openPicture = openPicture
  }

  private part(path: string | undefined): Part | undefined {
    if (!path) return undefined
    const old = this.known.get(path)
    if (old) return old
    const xml = this.texts.get(path)
    if (xml === undefined) return undefined
    const slash = path.lastIndexOf('/') + 1
    const rels = this.texts.get(`${path.slice(0, slash)}_rels/${path.slice(slash)}.rels`)
    const links: Part['links'] = {}
    for (const { attrs } of rels ? all(readTree(rels), 'Relationship') : []) {
      const target = attrs.Target ?? ''
      links[attrs.Id] = {
        target:
          attrs.TargetMode === 'External'
            ? ''
            : clean(target.startsWith('/') ? target : path.slice(0, slash) + target),
        type: (attrs.Type ?? '').split('/').at(-1)!,
      }
    }
    const made = { path, tree: readTree(xml), links }
    this.known.set(path, made)
    return made
  }
  private linked = (part: Part | undefined, type: string) =>
    this.part(Object.values(part?.links ?? {}).find((link) => link.type === type)?.target)

  deck(): Deck {
    const main = this.part('ppt/presentation.xml')
    const size = find(main?.tree, 'sldSz')
    if (!main)
      throw new Error(
        'This is not a PowerPoint file, or one from before 2007. Open it in PowerPoint and save it as .pptx first.',
      )
    const slides = all(find(main.tree, 'sldIdLst'), 'sldId').flatMap(({ attrs }) => {
      const path = main.links[attrs['r:id']]?.target
      const part = this.part(path)
      return part ? [{ path, hidden: part.tree.attrs.show === '0' }] : []
    })
    return {
      width: int(size?.attrs.cx, 9_144_000) / EMU,
      height: int(size?.attrs.cy, 6_858_000) / EMU,
      slides,
      first: int(main.tree.attrs.firstSlideNum, 1),
    }
  }

  private setting(path: string, number: number, printed: number): Setting {
    const slide = this.part(path)!
    const layout = this.linked(slide, 'slideLayout')
    const master = this.linked(layout, 'slideMaster')
    const theme = this.linked(master, 'theme')
    const map =
      [slide, layout]
        .map((each) => find(each?.tree, 'clrMapOvr', 'overrideClrMapping'))
        .find(Boolean) ?? find(master?.tree, 'clrMap')
    const face = (kind: string) =>
      find(theme?.tree, 'themeElements', 'fontScheme', kind, 'latin')?.attrs.typeface || 'Calibri'
    return {
      slide,
      layout,
      master,
      theme,
      palette: readPalette(theme?.tree, map),
      fonts: { major: face('majorFont'), minor: face('minorFont') },
      number,
      printed,
    }
  }

  private lack(what: string, number: number) {
    const slides = this.missing.get(what) ?? new Set()
    slides.add(number)
    this.missing.set(what, slides)
  }

  private picture(path: string | undefined, number: number): Promise<Picture | undefined> {
    if (!path) return Promise.resolve(undefined)
    let made = this.pictures.get(path)
    if (!made) {
      made = this.openPicture(path).catch(() => undefined)
      this.pictures.set(path, made)
    }
    return made.then((picture) => {
      if (!picture)
        this.lack(
          /\.(?:emf|wmf)$/i.test(path) ? 'drawings in an old Windows format' : 'pictures',
          number,
        )
      return picture
    })
  }

  /** Draws one slide in points. The text and its places are given back, for searching. */
  async draw(ctx: Ctx, deck: Deck, index: number, number: number): Promise<Placed[]> {
    const on = this.setting(deck.slides[index].path, number, deck.first + index)
    const placed: Placed[] = []
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, deck.width, deck.height)
    for (const part of [on.slide, on.layout, on.master]) {
      const back = find(part?.tree, 'cSld', 'bg')
      if (!back) continue
      await this.background(ctx, back, part!, on, deck)
      break
    }
    const layers: [Part | undefined, boolean][] = [
      [
        on.master,
        on.slide.tree.attrs.showMasterSp !== '0' && on.layout?.tree.attrs.showMasterSp !== '0',
      ],
      [on.layout, on.slide.tree.attrs.showMasterSp !== '0'],
      [on.slide, true],
    ]
    for (const [part, shown] of layers) {
      if (!part || !shown) continue
      for (const node of shapesOf(find(part.tree, 'cSld', 'spTree'))) {
        // places to be filled in are only drawn where they are filled
        if (part !== on.slide && lookAt(node)) continue
        await this.shape(ctx, node, part, on, placed)
      }
    }
    return placed
  }

  private async background(ctx: Ctx, back: Node, part: Part, on: Setting, deck: Deck) {
    const own = find(back, 'bgPr')
    const style = find(back, 'bgRef')
    let fill = own?.children.find(({ name }) => /Fill$/.test(name))
    let from = part
    let colour: Rgba | undefined
    if (style) {
      colour = colourIn(style, on.palette)
      const at = int(style.attrs.idx) - 1001
      fill = find(on.theme?.tree, 'themeElements', 'fmtScheme', 'bgFillStyleLst')?.children[at]
      from = on.theme ?? part
    }
    const box = (pen: Ctx) => {
      pen.beginPath()
      pen.rect(0, 0, deck.width, deck.height)
    }
    await this.fill(ctx, fill, box, deck.width, deck.height, from, on, colour)
  }

  /** `path` puts the outline onto the canvas; it is called right before filling. */
  private async fill(
    ctx: Ctx,
    fill: Node | undefined,
    path: (ctx: Ctx) => void,
    w: number,
    h: number,
    part: Part,
    on: Setting,
    own?: Rgba,
    evenOdd = false,
  ) {
    if (!fill || fill.name === 'noFill') return
    const rule = evenOdd ? 'evenodd' : 'nonzero'
    if (fill.name === 'blipFill') {
      const blip = find(fill, 'blip')
      const found = await this.picture(part.links[blip?.attrs['r:embed'] ?? '']?.target, on.number)
      if (!found) {
        if (blip?.attrs['r:link']) this.lack('pictures that are only linked', on.number)
        return
      }
      if (find(blip, 'lum') ?? find(blip, 'biLevel'))
        this.lack('pictures with other brightness or contrast', on.number)
      const picture = this.toned(found, blip, on, own)
      ctx.save()
      path(ctx)
      ctx.clip(rule)
      ctx.globalAlpha *= int(find(blip, 'alphaModFix')?.attrs.amt, 100_000) / 100_000
      const tile = find(fill, 'tile')
      if (tile) {
        const [sx, sy] = [int(tile.attrs.sx, 1e5) / 1e5, int(tile.attrs.sy, 1e5) / 1e5]
        // pictures count 96 to the inch here, which is three quarters of a point each
        const [tw, th] = [
          Math.max(2, picture.width * 0.75 * sx),
          Math.max(2, picture.height * 0.75 * sy),
        ]
        for (let y = 0; y < h; y += th)
          for (let x = 0; x < w; x += tw) ctx.drawImage(picture.draw, x, y, tw, th)
      } else this.crop(ctx, picture, find(fill, 'srcRect'), find(fill, 'stretch', 'fillRect'), w, h)
      ctx.restore()
      return
    }
    path(ctx)
    const colour = this.paint(ctx, fill, w, h, on, own)
    if (!colour) return
    ctx.fillStyle = colour
    ctx.fill(rule)
  }

  /** A picture can be given two other colours, one for its dark and one for its light parts. */
  private toned(picture: Picture, blip: Node | undefined, on: Setting, own?: Rgba): Picture {
    const two = find(blip, 'duotone')?.children.map((each) => readColour(each, on.palette, own))
    const grey = find(blip, 'grayscl')
    if (!grey && !(two?.[0] && two[1])) return picture
    const [dark, light] =
      two?.[0] && two[1]
        ? [two[0], two[1]]
        : [
            { r: 0, g: 0, b: 0 },
            { r: 255, g: 255, b: 255 },
          ]
    const canvas = createCanvas(picture.width, picture.height)
    const ctx = canvas.getContext('2d') as Context
    ctx.drawImage(picture.draw, 0, 0, picture.width, picture.height)
    const image = ctx.getImageData(0, 0, picture.width, picture.height)
    const { data } = image
    for (let i = 0; i < data.length; i += 4) {
      const share = (0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2]) / 255
      data[i] = dark.r + (light.r - dark.r) * share
      data[i + 1] = dark.g + (light.g - dark.g) * share
      data[i + 2] = dark.b + (light.b - dark.b) * share
    }
    ctx.putImageData(image, 0, 0)
    return { ...picture, draw: canvas }
  }

  private paint(
    ctx: Ctx,
    fill: Node,
    w: number,
    h: number,
    on: Setting,
    own?: Rgba,
  ): string | CanvasGradient | undefined {
    if (fill.name === 'solidFill') {
      const colour = colourIn(fill, on.palette, own)
      return colour && css(colour)
    }
    if (fill.name === 'pattFill') {
      // from a step away a pattern is a mix of its two colours
      const [a, b] = ['fgClr', 'bgClr'].map((name) => colourIn(find(fill, name), on.palette, own))
      if (!a || !b) return undefined
      const share = (int(/\d+$/.exec(fill.attrs.prst ?? '')?.[0], 40) || 40) / 100
      const mix = (key: 'r' | 'g' | 'b') => a[key] * share + b[key] * (1 - share)
      return css({ r: mix('r'), g: mix('g'), b: mix('b'), a: 1 })
    }
    if (fill.name !== 'gradFill') return undefined
    const stops = all(find(fill, 'gsLst'), 'gs')
      .map((stop) => ({
        at: int(stop.attrs.pos) / 100_000,
        colour: colourIn(stop, on.palette, own),
      }))
      .filter(({ colour }) => colour)
      .sort((a, b) => a.at - b.at)
    if (!stops.length) return undefined
    const path = find(fill, 'path')
    let made: CanvasGradient
    if (path) {
      const to = find(path, 'fillToRect')
      const x = ((int(to?.attrs.l) + (100_000 - int(to?.attrs.r))) / 200_000) * w
      const y = ((int(to?.attrs.t) + (100_000 - int(to?.attrs.b))) / 200_000) * h
      made = ctx.createRadialGradient(
        x,
        y,
        0,
        x,
        y,
        Math.max(Math.hypot(x, y), Math.hypot(w - x, h - y), 0.01),
      )
    } else {
      const turn = ((int(find(fill, 'lin')?.attrs.ang) / 60_000) * Math.PI) / 180
      const [dx, dy] = [Math.cos(turn), Math.sin(turn)]
      const half = (Math.abs(dx) * w + Math.abs(dy) * h) / 2
      made = ctx.createLinearGradient(
        w / 2 - dx * half,
        h / 2 - dy * half,
        w / 2 + dx * half,
        h / 2 + dy * half,
      )
    }
    for (const { at, colour } of stops)
      made.addColorStop(Math.min(1, Math.max(0, at)), css(colour!))
    return made
  }

  private crop(
    ctx: Ctx,
    picture: Picture,
    source: Node | undefined,
    target: Node | undefined,
    w: number,
    h: number,
  ) {
    const share = (node: Node | undefined, key: string) => int(node?.attrs[key]) / 100_000
    const { width, height } = picture
    const [l, t, r, b] = ['l', 't', 'r', 'b'].map((key) => share(source, key))
    const [x, y] = [share(target, 'l') * w, share(target, 't') * h]
    const [wide, high] = [w - x - share(target, 'r') * w, h - y - share(target, 'b') * h]
    // cut by less than nothing means empty room around it
    const [cw, ch] = [Math.max(0.001, 1 - l - r), Math.max(0.001, 1 - t - b)]
    ctx.save()
    ctx.beginPath()
    ctx.rect(x, y, wide, high)
    ctx.clip()
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(
      picture.draw,
      0,
      0,
      width,
      height,
      x - (l / cw) * wide,
      y - (t / ch) * high,
      wide / cw,
      high / ch,
    )
    ctx.restore()
  }

  private stroke(
    ctx: Ctx,
    line: Node | undefined,
    style: Node | undefined,
    path: (ctx: Ctx) => void,
    w: number,
    h: number,
    on: Setting,
    ends?: [Point, Point],
  ) {
    const base =
      style && int(style.attrs.idx)
        ? find(on.theme?.tree, 'themeElements', 'fmtScheme', 'lnStyleLst')?.children[
            int(style.attrs.idx) - 1
          ]
        : undefined
    const fill = [line, base]
      .flatMap((node) => node?.children ?? [])
      .find(({ name }) => /Fill$/.test(name))
    if (!fill || fill.name === 'noFill') return
    const paint = this.paint(ctx, fill, w, h, on, colourIn(style, on.palette))
    if (!paint) return
    const width = int(line?.attrs.w ?? base?.attrs.w, 9525) / EMU
    ctx.save()
    ctx.strokeStyle = paint
    ctx.lineWidth = Math.max(0.25, width)
    const dash = find(line, 'prstDash')?.attrs.val ?? 'solid'
    const pattern: Record<string, number[]> = {
      dash: [4, 3],
      sysDash: [3, 1],
      lgDash: [8, 3],
      dot: [1, 3],
      sysDot: [1, 1],
      dashDot: [4, 3, 1, 3],
      lgDashDot: [8, 3, 1, 3],
      sysDashDot: [3, 1, 1, 1],
      lgDashDotDot: [8, 3, 1, 3, 1, 3],
      sysDashDotDot: [3, 1, 1, 1, 1, 1],
    }
    ctx.setLineDash((pattern[dash] ?? []).map((v) => v * ctx.lineWidth))
    ctx.lineCap = line?.attrs.cap === 'rnd' ? 'round' : line?.attrs.cap === 'sq' ? 'square' : 'butt'
    ctx.lineJoin = find(line, 'miter') ? 'miter' : 'round'
    path(ctx)
    ctx.stroke()
    ctx.setLineDash([])
    ctx.fillStyle = paint
    if (ends) {
      // each points the way the line runs where it ends
      const [near, far] = ends
      this.tip(ctx, find(line, 'headEnd'), ...near, 0, 0, ctx.lineWidth)
      this.tip(ctx, find(line, 'tailEnd'), ...far, w, h, ctx.lineWidth)
    }
    ctx.restore()
  }

  /** What a line ends in; it points from the first place to the second. */
  private tip(
    ctx: Ctx,
    end: Node | undefined,
    fx: number,
    fy: number,
    tx: number,
    ty: number,
    width: number,
  ) {
    const type = end?.attrs.type
    if (!type || type === 'none') return
    const by: Record<string, number> = { sm: 2, med: 3, lg: 5 }
    const thick = Math.max(width, 0.75)
    const [long, wide] = [thick * by[end?.attrs.len ?? 'med'], thick * by[end?.attrs.w ?? 'med']]
    ctx.save()
    ctx.translate(tx, ty)
    ctx.rotate(Math.atan2(ty - fy, tx - fx))
    ctx.beginPath()
    if (type === 'oval') ctx.ellipse(0, 0, long / 2, wide / 2, 0, 0, Math.PI * 2)
    else if (type === 'diamond') {
      ctx.moveTo(long / 2, 0)
      ctx.lineTo(0, wide / 2)
      ctx.lineTo(-long / 2, 0)
      ctx.lineTo(0, -wide / 2)
      ctx.closePath()
    } else {
      ctx.moveTo(0, 0)
      ctx.lineTo(-long, wide / 2)
      if (type === 'stealth') ctx.lineTo(-long * 0.6, 0)
      ctx.lineTo(-long, -wide / 2)
      if (type === 'arrow') {
        ctx.moveTo(-long, wide / 2)
        ctx.lineTo(0, 0)
        ctx.lineTo(-long, -wide / 2)
        ctx.stroke()
        ctx.restore()
        return
      }
      ctx.closePath()
    }
    ctx.fill()
    ctx.restore()
  }

  /** The same place on the layout and the master, which say what the slide leaves out. */
  private above(node: Node, on: Setting): Node[] {
    const place = lookAt(node)
    if (!place) return []
    const { type = 'body', idx } = place.attrs
    const search = (part: Part | undefined, byIndex: boolean): Node | undefined => {
      const options = shapesOf(find(part?.tree, 'cSld', 'spTree')).filter(lookAt)
      const same = (other: string | undefined) => {
        const kind = (value: string | undefined) =>
          value === 'ctrTitle'
            ? 'title'
            : value === 'subTitle' || value === 'obj' || !value
              ? 'body'
              : value
        return kind(other) === kind(type)
      }
      return (
        (byIndex && idx !== undefined
          ? options.find((each) => lookAt(each)!.attrs.idx === idx)
          : undefined) ??
        options.find((each) => (lookAt(each)!.attrs.type ?? 'body') === type) ??
        options.find((each) => same(lookAt(each)!.attrs.type))
      )
    }
    const middle = search(on.layout, true)
    // the layout may call it something the master has not got
    const last = search(on.master, false) ?? undefined
    return [middle, last].filter((each) => each !== undefined)
  }

  private async shape(
    ctx: Ctx,
    node: Node,
    part: Part,
    on: Setting,
    placed: Placed[],
    within: Within = asIs,
  ): Promise<void> {
    if (
      yes(
        (
          find(node, 'nvSpPr') ??
          find(node, 'nvPicPr') ??
          find(node, 'nvGrpSpPr') ??
          find(node, 'nvGraphicFramePr') ??
          find(node, 'nvCxnSpPr')
        )?.children.find(({ name }) => name === 'cNvPr')?.attrs.hidden,
      )
    )
      return
    if (node.name === 'grpSp') return this.group(ctx, node, part, on, placed, within)
    if (!['sp', 'pic', 'cxnSp', 'graphicFrame'].includes(node.name)) return
    const above = part === on.slide ? this.above(node, on) : []
    const props = find(node, 'spPr')
    const place = [
      find(props, 'xfrm') ?? find(node, 'xfrm'),
      ...above.map((each) => find(each, 'spPr', 'xfrm')),
    ].find((each) => find(each, 'ext'))
    if (!place) return
    const spot = within(spotOf(place))
    const { w, h } = spot
    ctx.save()
    ctx.translate(spot.x, spot.y)
    ctx.rotate((spot.turn * Math.PI) / 180)
    const [fx, fy] = [spot.flipX ? -1 : 1, spot.flipY ? -1 : 1]

    if (node.name === 'graphicFrame') {
      ctx.translate(-w / 2, -h / 2)
      await this.frame(ctx, node, part, on, w, h, placed)
      ctx.restore()
      return
    }

    ctx.save()
    ctx.scale(fx, fy)
    ctx.translate(-w / 2, -h / 2)
    const shaped = [props, ...above.map((each) => find(each, 'spPr'))].find(
      (each) => find(each, 'prstGeom') ?? find(each, 'custGeom'),
    )
    const preset = find(shaped, 'prstGeom')
    const custom = find(shaped, 'custGeom')
    let outline: Outline | undefined
    if (custom) outline = customShape(custom, w, h)
    else {
      const given: Record<string, number> = {}
      for (const { attrs } of all(find(preset, 'avLst'), 'gd'))
        given[attrs.name] = int(attrs.fmla?.replace(/^val\s+/, ''))
      const name = preset?.attrs.prst ?? (node.name === 'cxnSp' ? 'line' : 'rect')
      outline = presetShape(name, w, h, given)
      if (!outline) {
        this.lack('shapes that are drawn as plain boxes', on.number)
        outline = presetShape('rect', w, h, {})
      }
    }
    const path = (pen: Ctx) => {
      pen.beginPath()
      outline!.draw(pen)
    }
    const style = find(node, 'style')
    this.shade(ctx, props, find(style, 'effectRef'), on)
    if (node.name === 'pic') {
      await this.fill(ctx, find(node, 'blipFill'), path, w, h, part, on)
    } else if (!outline!.open || outline!.inside) {
      const area = (pen: Ctx) => {
        pen.beginPath()
        ;(outline!.inside ?? outline!.draw)(pen)
      }
      let fill = [props, ...above.map((each) => find(each, 'spPr'))]
        .flatMap((each) => each?.children ?? [])
        .find(({ name }) => /Fill$/.test(name))
      let own: Rgba | undefined
      const ref = find(style, 'fillRef')
      if (!fill && int(ref?.attrs.idx)) {
        own = colourIn(ref, on.palette)
        fill = find(on.theme?.tree, 'themeElements', 'fmtScheme', 'fillStyleLst')?.children[
          int(ref!.attrs.idx) - 1
        ]
      }
      if (fill?.name === 'grpFill') fill = this.groupFill
      await this.fill(ctx, fill, area, w, h, part, on, own, outline!.evenOdd)
    }
    ctx.shadowColor = 'transparent'
    const line = [props, ...above.map((each) => find(each, 'spPr'))]
      .map((each) => find(each, 'ln'))
      .find(Boolean)
    this.stroke(
      ctx,
      line,
      find(style, 'lnRef'),
      path,
      w,
      h,
      on,
      outline!.open ? [outline!.tips?.[0] ?? [w, h], outline!.tips?.[1] ?? [0, 0]] : undefined,
    )
    ctx.restore()

    const body = find(node, 'txBody')
    if (body) {
      const [l, t, r, b] = outline!.text ?? [0, 0, 1, 1]
      // upside down shapes turn their text with them, mirrored ones do not mirror it
      if (fy < 0) ctx.rotate(Math.PI)
      ctx.translate(-w / 2 + l * w, -h / 2 + t * h)
      const kind = lookAt(node)?.attrs.type ?? (lookAt(node) ? 'body' : undefined)
      const styles = find(on.master?.tree, 'txStyles')
      const list = !kind
        ? undefined
        : /^(?:title|ctrTitle)$/.test(kind)
          ? find(styles, 'titleStyle')
          : /^(?:body|subTitle|obj|pic|tbl|chart)$/.test(kind)
            ? find(styles, 'bodyStyle')
            : find(styles, 'otherStyle')
      const usual = readColour(find(style, 'fontRef')?.children[0], on.palette)
      const boxes = [...above].reverse().map((each) => find(each, 'txBody', 'bodyPr'))
      const set = find(body, 'bodyPr')?.attrs ?? {}
      if (int(set.numCol, 1) > 1) this.lack('text in columns', on.number)
      if (
        int(set.rot) ||
        /wordArt|mongolian/.test(set.vert ?? '') ||
        find(body, 'bodyPr', 'prstTxWarp')
      )
        this.lack('text that is bent, stacked or turned by itself', on.number)
      const read = readBody(body, {
        palette: on.palette,
        fonts: on.fonts,
        lists: [
          find(this.part('ppt/presentation.xml')?.tree, 'defaultTextStyle'),
          list,
          ...[...above].reverse().map((each) => find(each, 'txBody', 'lstStyle')),
          find(body, 'lstStyle'),
        ],
        boxes: [...boxes, find(body, 'bodyPr')],
        // the style of a shape stands above the usual text of the deck
        usual,
        field: fieldOf(on.printed),
      })
      if (usual) this.styled(read, body, usual)
      drawBody(ctx, read, w * (r - l), h * (b - t), placed)
    }
    ctx.restore()
  }

  /** Text without a colour of its own takes the one the shape's style names. */
  private styled(read: ReturnType<typeof readBody>, body: Node, usual: Rgba) {
    all(body, 'p').forEach((paragraph, i) => {
      const parts = paragraph.children.filter(
        ({ name }) => name === 'r' || name === 'fld' || name === 'br',
      )
      parts.forEach((each, k) => {
        const own = find(each, 'rPr')
        const run = read.paragraphs[i].runs[k]
        if (run && !own?.children.some(({ name }) => /Fill$/.test(name) || name === 'hlinkClick'))
          run.look = { ...run.look, colour: usual }
      })
    })
  }

  private shade(ctx: Ctx, props: Node | undefined, style: Node | undefined, on: Setting) {
    const themed = find(on.theme?.tree, 'themeElements', 'fmtScheme', 'effectStyleLst')?.children[
      int(style?.attrs.idx) - 1
    ]
    const shadow = find(find(props, 'effectLst') ?? find(themed, 'effectLst'), 'outerShdw')
    if (!shadow) return
    // canvases measure shadows in finished pixels, whatever they are scaled by
    const { a, b } = ctx.getTransform()
    const scale = Math.hypot(a, b)
    const turn = ((int(shadow.attrs.dir) / 60_000) * Math.PI) / 180
    const far = (int(shadow.attrs.dist) / EMU) * scale
    const colour = colourIn(shadow, on.palette, colourIn(style, on.palette))
    ctx.shadowColor = css(colour ?? { r: 0, g: 0, b: 0, a: 0.4 })
    ctx.shadowBlur = (int(shadow.attrs.blurRad) / EMU) * scale
    ctx.shadowOffsetX = Math.cos(turn) * far
    ctx.shadowOffsetY = Math.sin(turn) * far
  }

  private groupFill: Node | undefined

  private async group(
    ctx: Ctx,
    node: Node,
    part: Part,
    on: Setting,
    placed: Placed[],
    within: Within,
  ) {
    const props = find(node, 'grpSpPr')
    const place = find(props, 'xfrm')
    const own = within(spotOf(place))
    const inner = (key: string, name: string) => int(find(place, name)?.attrs[key]) / EMU
    const [cw, ch] = [inner('cx', 'chExt') || own.w, inner('cy', 'chExt') || own.h]
    const [sx, sy] = [cw ? own.w / cw : 1, ch ? own.h / ch : 1]
    const [cos, sin] = [Math.cos((own.turn * Math.PI) / 180), Math.sin((own.turn * Math.PI) / 180)]
    const inside: Within = place
      ? (spot) => {
          let x = (spot.x - inner('x', 'chOff') - cw / 2) * sx
          let y = (spot.y - inner('y', 'chOff') - ch / 2) * sy
          if (own.flipX) x = -x
          if (own.flipY) y = -y
          // what lies on its side is stretched along its own sides, which are the other ones
          const lying = Math.abs(Math.round(spot.turn / 90)) % 2 === 1
          return {
            x: own.x + x * cos - y * sin,
            y: own.y + x * sin + y * cos,
            w: spot.w * (lying ? sy : sx),
            h: spot.h * (lying ? sx : sy),
            turn: own.turn + (own.flipX !== own.flipY ? -spot.turn : spot.turn),
            flipX: spot.flipX !== own.flipX,
            flipY: spot.flipY !== own.flipY,
          }
        }
      : within
    const before = this.groupFill
    this.groupFill =
      props?.children.find(({ name }) => /Fill$/.test(name) && name !== 'grpFill') ?? before
    for (const child of shapesOf(node)) await this.shape(ctx, child, part, on, placed, inside)
    this.groupFill = before
  }

  private async frame(
    ctx: Ctx,
    node: Node,
    part: Part,
    on: Setting,
    w: number,
    h: number,
    placed: Placed[],
  ) {
    const data = find(node, 'graphic', 'graphicData')
    const table = find(data, 'tbl')
    if (table) return this.table(ctx, table, on, placed)
    const kind = data?.attrs.uri ?? ''
    const preview = find(data, 'pic') ?? find(data, 'oleObj', 'pic')
    if (preview) {
      const picture = await this.picture(
        part.links[find(preview, 'blipFill', 'blip')?.attrs['r:embed'] ?? '']?.target,
        on.number,
      )
      if (picture) ctx.drawImage(picture.draw, 0, 0, w, h)
      return
    }
    const what = /chart/.test(kind)
      ? 'charts'
      : /diagram/.test(kind)
        ? 'SmartArt'
        : 'embedded objects'
    this.lack(what, on.number)
    ctx.strokeStyle = '#9aa0aa'
    ctx.lineWidth = 0.75
    ctx.setLineDash([4, 3])
    ctx.strokeRect(0, 0, w, h)
    ctx.setLineDash([])
    ctx.fillStyle = '#6b717b'
    ctx.font = '11px sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(
      /chart/.test(kind) ? 'A chart is here in the slides' : 'Something is here in the slides',
      w / 2,
      h / 2,
    )
    ctx.textAlign = 'left'
  }

  private async table(ctx: Ctx, table: Node, on: Setting, placed: Placed[]) {
    const props = find(table, 'tblPr')
    const flags = props?.attrs ?? {}
    const columns = all(find(table, 'tblGrid'), 'gridCol').map(({ attrs }) => int(attrs.w) / EMU)
    const rows = all(table, 'tr')
    const id = find(props, 'tableStyleId')?.text.trim()
    const main = this.part('ppt/presentation.xml')
    let style = tableStyle(id, this.linked(main, 'tableStyles')?.tree)
    if (!style) {
      this.lack('the colours of some tables', on.number)
      style = tableStyle('{5C22544A-7EE6-4342-B048-85BDC9FD1C3A}', undefined)!
    }
    const total = columns.reduce((sum, v) => sum + v, 0)
    const wide = (column: number, span: number) =>
      columns.slice(column, column + span).reduce((sum, v) => sum + v, 0)
    const cells = rows.flatMap((row, r) =>
      all(row, 'tc').flatMap((cell, c) => {
        if (yes(cell.attrs.hMerge) || yes(cell.attrs.vMerge)) return []
        const own = find(cell, 'tcPr')
        const rowSpan = Math.min(rows.length - r, int(cell.attrs.rowSpan, 1))
        const columnSpan = int(cell.attrs.gridSpan, 1)
        const look = cellStyle(style, flags, {
          row: r,
          column: c,
          rows: rows.length,
          columns: columns.length,
          rowSpan,
          columnSpan,
        })
        const body = find(cell, 'txBody')
        const read =
          body &&
          readBody(body, {
            palette: on.palette,
            fonts: on.fonts,
            lists: [find(main?.tree, 'defaultTextStyle'), find(body, 'lstStyle')],
            boxes: [find(body, 'bodyPr')],
            field: fieldOf(on.printed),
          })
        if (read) {
          const usual = colourIn(look.text, on.palette)
          if (usual) this.styled(read, body, usual)
          if (look.bold)
            all(body, 'p').forEach((paragraph, i) =>
              paragraph.children
                .filter(({ name }) => name === 'r' || name === 'fld' || name === 'br')
                .forEach((each, k) => {
                  const run = read.paragraphs[i].runs[k]
                  if (run && find(each, 'rPr')?.attrs.b === undefined)
                    run.look = { ...run.look, bold: true }
                }),
            )
          const margin = (key: string, usualMargin: number) =>
            int(own?.attrs[key], usualMargin) / EMU
          read.inset = [
            margin('marL', 91_440),
            margin('marT', 45_720),
            margin('marR', 91_440),
            margin('marB', 45_720),
          ]
          read.anchor = own?.attrs.anchor ?? 't'
          read.turn = own?.attrs.vert === 'vert' ? 90 : own?.attrs.vert === 'vert270' ? 270 : 0
        }
        return [{ r, c, own, read, look, rowSpan, columnSpan }]
      }),
    )
    // a row grows with its text, which the file does not always say
    const heights = rows.map((row) => int(row.attrs.h) / EMU)
    for (const { r, c, read, rowSpan, columnSpan } of [...cells].sort(
      (a, b) => a.rowSpan - b.rowSpan,
    )) {
      if (!read) continue
      const [left, top, right, bottom] = read.inset
      const room = read.turn ? Infinity : wide(c, columnSpan) - left - right
      const lines = layLines(ctx, read.paragraphs, room)
      const need = read.turn
        ? Math.max(...lines.map((line) => line.width)) + left + right
        : linesHeight(lines) + top + bottom
      const have = heights.slice(r, r + rowSpan).reduce((sum, v) => sum + v, 0)
      if (need > have && !(read.turn && have)) heights[r + rowSpan - 1] += need - have
    }
    const top = (r: number) => heights.slice(0, r).reduce((sum, v) => sum + v, 0)
    for (const pass of ['ground', 'lines'] as const) {
      for (const { r, c, own, read, look, rowSpan, columnSpan } of cells) {
        const w = wide(c, columnSpan)
        const h = heights.slice(r, r + rowSpan).reduce((sum, v) => sum + v, 0)
        const x = wide(0, c)
        ctx.save()
        // tables that are read from the right begin there
        ctx.translate(yes(flags.rtl) ? total - x - w : x, top(r))
        if (pass === 'ground') {
          const theme = find(on.theme?.tree, 'themeElements', 'fmtScheme', 'fillStyleLst')
          const fill =
            own?.children.find(({ name }) => /Fill$/.test(name)) ??
            look.fill ??
            theme?.children[int(look.fillRef?.attrs.idx) - 1]
          const box = (pen: Ctx) => {
            pen.beginPath()
            pen.rect(0, 0, w, h)
          }
          await this.fill(ctx, fill, box, w, h, on.slide, on, colourIn(look.fillRef, on.palette))
          if (read) drawBody(ctx, read, w, h, placed)
        } else {
          const sides: [keyof typeof look.lines, number, number, number, number][] = [
            ['lnL', 0, 0, 0, h],
            ['lnR', w, 0, w, h],
            ['lnT', 0, 0, w, 0],
            ['lnB', 0, h, w, h],
          ]
          for (const [name, ax, ay, bx, by] of sides) {
            const drawn = find(own, name) ?? look.lines[name]
            const line = (pen: Ctx) => {
              pen.beginPath()
              pen.moveTo(ax, ay)
              pen.lineTo(bx, by)
            }
            if (drawn?.name === 'lnRef') this.stroke(ctx, undefined, drawn, line, w, h, on)
            else if (drawn) this.stroke(ctx, drawn, undefined, line, w, h, on)
          }
        }
        ctx.restore()
      }
    }
  }
}
