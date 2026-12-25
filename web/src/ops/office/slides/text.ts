import { colourIn, css, type Palette, type Rgba } from './colour'
import { all, find, int, yes, type Node } from './xml'

/** Pixels are points here; the canvas is scaled as a whole. */
export const EMU = 12_700

export interface RunLook {
  size: number
  bold: boolean
  italic: boolean
  underline: boolean
  strike: boolean
  caps: boolean
  /** points added between letters */
  spread: number
  /** share of the size it is raised by */
  raise: number
  colour: Rgba
  /** a stroke of a marker behind it */
  marked?: Rgba
  face: string
}

export interface TextRun {
  text: string
  look: RunLook
}

interface ParagraphLook {
  align: string
  rtl: boolean
  left: number
  indent: number
  /** a share of the usual height, or points when negative */
  line: number
  before: number
  after: number
  /** places that tabs go to, and how far apart they are after the last */
  tabs: { at: number; align: string }[]
  tab: number
  bullet?: { text: string; colour?: Rgba; share: number; face?: string }
}

interface Paragraph {
  runs: TextRun[]
  look: ParagraphLook
  size: number
  /** of an empty one, which is as high as its text would be */
  empty: RunLook
}

export interface TextBody {
  paragraphs: Paragraph[]
  /** left, top, right, bottom */
  inset: [number, number, number, number]
  anchor: string
  wrap: boolean
  /** degrees the text is turned by inside its box */
  turn: number
}

export interface Fonts {
  major: string
  minor: string
}

/** Free fonts of the same width stand in where Office's own are not there. */
const TWINS: Record<string, string> = {
  calibri: 'Calibri, Carlito',
  'calibri light': "'Calibri Light', Calibri, Carlito",
  cambria: 'Cambria, Caladea',
  arial: 'Arial, Liberation Sans, Helvetica',
  'times new roman': "'Times New Roman', Liberation Serif, Times",
  'courier new': "'Courier New', Liberation Mono, Courier",
  aptos: 'Aptos, Carlito, Calibri',
  'aptos display': "'Aptos Display', Aptos, Carlito, Calibri",
  helvetica: 'Helvetica, Arial',
}
const SERIFS = /times|georgia|cambria|garamond|serif|roman|palatino|book|baskerville|didot/i
const MONO = /courier|consolas|mono|menlo/i

export function fontStack(face: string): string {
  const clean = face.replace(/["\\;{}]/g, '')
  const own = TWINS[clean.toLowerCase()] ?? `"${clean}"`
  const last = MONO.test(clean)
    ? 'monospace'
    : SERIFS.test(clean) && !/sans/i.test(clean)
      ? 'serif'
      : 'sans-serif'
  return `${own}, "Nirmala UI", ${last}`
}

export const fontOf = ({ size, bold, italic, face, raise }: RunLook) =>
  `${italic ? 'italic ' : ''}${bold ? '700 ' : ''}${raise ? size * 0.66 : size}px ${fontStack(face)}`

/** "arabicPeriod", "romanLcParenR" and the like: which signs, and what stands around them. */
function numbered(type: string, n: number): string {
  const [, signs, around] =
    /^(arabic|alphaLc|alphaUc|romanLc|romanUc)(Period|ParenR|ParenBoth|Plain)$/.exec(type) ?? []
  if (!signs) return /^circle/.test(type) && n <= 20 ? String.fromCodePoint(0x245f + n) : `${n}.`
  const own = signs.startsWith('alpha')
    ? letters(n)
    : signs.startsWith('roman')
      ? roman(n)
      : String(n)
  const cased = signs.endsWith('Lc')
    ? own.toLowerCase()
    : signs.endsWith('Uc')
      ? own.toUpperCase()
      : own
  return around === 'Period'
    ? `${cased}.`
    : around === 'ParenR'
      ? `${cased})`
      : around === 'ParenBoth'
        ? `(${cased})`
        : cased
}
const letters = (n: number): string =>
  (n > 26 ? letters(Math.floor((n - 1) / 26)) : '') + String.fromCharCode(97 + ((n - 1) % 26))
const roman = (n: number): string => {
  const steps: [number, string][] = [
    [1000, 'M'],
    [900, 'CM'],
    [500, 'D'],
    [400, 'CD'],
    [100, 'C'],
    [90, 'XC'],
    [50, 'L'],
    [40, 'XL'],
    [10, 'X'],
    [9, 'IX'],
    [5, 'V'],
    [4, 'IV'],
    [1, 'I'],
  ]
  let out = ''
  for (const [value, sign] of steps) for (; n >= value; n -= value) out += sign
  return out
}

/** Signs of Wingdings and Symbol that bullets are made of, as ones every font has. */
const BULLETS: Record<string, string> = {
  '§': '▪',
  '\uf0a7': '▪',
  Ø: '➢',
  '\uf0d8': '➢',
  ü: '✓',
  '\uf0fc': '✓',
  q: '❑',
  '\uf071': '❑',
  v: '❖',
  '\uf076': '❖',
  l: '●',
  '\uf06c': '●',
  n: '■',
  '\uf06e': '■',
  '·': '•',
  '\uf0b7': '•',
  à: '→',
  '\uf0e0': '→',
}

/** The last one that says something wins, so the general ones come first. */
type Chain = (Node | undefined)[]
const level = (list: Node | undefined, depth: number) => find(list, `lvl${depth + 1}pPr`)
const spacing = (node: Node | undefined, size: number): number | undefined => {
  const share = find(node, 'spcPct')
  if (share) return (int(share.attrs.val) / 100_000) * size * 1.2
  const points = find(node, 'spcPts')
  return points && int(points.attrs.val) / 100
}

export interface TextSettings {
  palette: Palette
  fonts: Fonts
  /** the lists of settings for each depth, the most general first */
  lists: (Node | undefined)[]
  /** settings of the box, the most general first */
  boxes: (Node | undefined)[]
  /** what the style of the shape says about its letters */
  usual?: Rgba
  /** what a field is filled with, by its kind and language; nothing leaves what the file says */
  field: (type: string, language: string | undefined) => string | undefined
}

export function readBody(body: Node, settings: TextSettings): TextBody {
  const { palette, fonts, lists, boxes, usual, field } = settings
  const last = <T>(pick: (node: Node) => T | undefined): T | undefined => {
    for (const node of [...boxes].reverse()) {
      const found = node && pick(node)
      if (found !== undefined) return found
    }
    return undefined
  }
  const fit = last((node) => node.children.find(({ name }) => /Autofit$/.test(name)))
  const shrink = fit?.name === 'normAutofit' ? int(fit.attrs.fontScale, 100_000) / 100_000 : 1
  const less = fit?.name === 'normAutofit' ? int(fit.attrs.lnSpcReduction) / 100_000 : 0
  const face = (name: string | undefined) =>
    name === '+mj-lt' ? fonts.major : !name || name.startsWith('+') ? fonts.minor : name

  const look = (chain: Chain): RunLook => {
    const attr = (key: string) => {
      for (const node of [...chain].reverse())
        if (node?.attrs[key] !== undefined) return node.attrs[key]
      return undefined
    }
    const child = (name: string) => {
      for (const node of [...chain].reverse()) {
        const found = find(node, name)
        if (found) return found
      }
      return undefined
    }
    const fill = [...chain]
      .reverse()
      .flatMap((node) => node?.children ?? [])
      .find(({ name }) => /Fill$/.test(name))
    const link = find(chain.at(-1), 'hlinkClick')
    const colour = (link &&
      !find(chain.at(-1), 'solidFill') &&
      colourIn(
        {
          name: '',
          attrs: {},
          text: '',
          children: [{ name: 'schemeClr', attrs: { val: 'hlink' }, children: [], text: '' }],
        },
        palette,
      )) ||
      (fill?.name === 'solidFill' && colourIn(fill, palette)) ||
      (fill?.name === 'gradFill' && colourIn(find(fill, 'gsLst', 'gs'), palette)) ||
      usual || { r: 0, g: 0, b: 0, a: 1 }
    const under = attr('u')
    return {
      size: (int(attr('sz'), 1800) / 100) * shrink,
      bold: yes(attr('b')),
      italic: yes(attr('i')),
      underline: (under !== undefined && under !== 'none') || Boolean(link),
      strike: /^(?:sng|dbl)Strike$/.test(attr('strike') ?? ''),
      caps: attr('cap') === 'all' || attr('cap') === 'small',
      spread: int(attr('spc')) / 100,
      raise: int(attr('baseline')) / 100_000,
      colour,
      marked: colourIn(child('highlight'), palette),
      face: face(child('latin')?.attrs.typeface),
    }
  }

  const counters: { kind: string; count: number }[] = []
  const paragraphs = all(body, 'p').map((node): Paragraph => {
    const own = find(node, 'pPr')
    const depth = Math.min(8, int(own?.attrs.lvl))
    const chain: Chain = [
      ...lists.map((list) => find(list, 'defPPr')),
      ...lists.map((list) => level(list, depth)),
      own,
    ]
    const attr = (key: string) => {
      for (const each of [...chain].reverse())
        if (each?.attrs[key] !== undefined) return each.attrs[key]
      return undefined
    }
    const child = (test: RegExp) => {
      for (const each of [...chain].reverse()) {
        const found = each?.children.find(({ name }) => test.test(name))
        if (found) return found
      }
      return undefined
    }
    const usualRun = chain.map((each) => find(each, 'defRPr'))
    const runs: TextRun[] = []
    for (const part of node.children) {
      if (part.name === 'br')
        runs.push({ text: '\n', look: look([...usualRun, find(part, 'rPr')]) })
      if (part.name !== 'r' && part.name !== 'fld') continue
      const text =
        (part.name === 'fld'
          ? field(part.attrs.type ?? '', find(part, 'rPr')?.attrs.lang)
          : undefined) ??
        find(part, 't')?.text ??
        ''
      const made = look([...usualRun, find(part, 'rPr')])
      runs.push({ text: made.caps ? text.toUpperCase() : text, look: made })
    }
    const empty = look([...usualRun, find(node, 'endParaRPr')])
    const size = runs.length ? Math.max(...runs.map((run) => run.look.size)) : empty.size
    const lines = child(/^lnSpc$/)
    const exact = find(lines, 'spcPts')
    const share = int(find(lines, 'spcPct')?.attrs.val, 100_000) / 100_000

    const kind = child(/^bu(?:None|Char|AutoNum|Blip)$/)
    let bullet: ParagraphLook['bullet']
    if (kind?.name === 'buAutoNum') {
      counters.length = Math.min(counters.length, depth + 1)
      const type = kind.attrs.type ?? 'arabicPeriod'
      const from = int(kind.attrs.startAt, 1)
      const before = counters[depth]
      const count = runs.length
        ? before?.kind === type
          ? before.count + 1
          : from
        : (before?.count ?? from - 1)
      counters[depth] = { kind: type, count }
      bullet = { text: numbered(type, Math.max(1, count)), share: 1 }
    } else {
      counters.length = Math.min(counters.length, depth)
      if (kind?.name === 'buChar') {
        const own = kind.attrs.char ?? '•'
        const font = child(/^buFont$/)?.attrs.typeface ?? ''
        const symbol = /wingdings|symbol|webdings/i.test(font)
        bullet = /wingdings 3/i.test(font)
          ? { text: '▶', share: 0.8 }
          : symbol || own > '\uf000'
            ? { text: BULLETS[own] ?? '•', share: 1 }
            : { text: own, share: 1, face: font.startsWith('+') ? undefined : font || undefined }
      } else if (kind?.name === 'buBlip') bullet = { text: '•', share: 1 }
    }
    if (bullet && runs.length) {
      bullet.colour = colourIn(child(/^buClr$/), palette)
      bullet.share *= int(child(/^buSzPct$/)?.attrs.val, 100_000) / 100_000
    } else bullet = undefined

    return {
      runs,
      size,
      empty,
      look: {
        align: attr('algn') ?? 'l',
        rtl: yes(attr('rtl')),
        // the margin where a line begins, which is on the right for Arabic and Hebrew
        left: int((yes(attr('rtl')) && attr('marR')) || attr('marL')) / EMU,
        indent: int(attr('indent')) / EMU,
        line: exact ? -int(exact.attrs.val) / 100 : Math.max(0.2, share - less),
        before: spacing(child(/^spcBef$/), size) ?? 0,
        tabs: all(child(/^tabLst$/), 'tab')
          .map((tab) => ({ at: int(tab.attrs.pos) / EMU, align: tab.attrs.algn ?? 'l' }))
          .sort((a, b) => a.at - b.at),
        tab: Math.max(1, int(attr('defTabSz'), 914_400) / EMU),
        after: spacing(child(/^spcAft$/), size) ?? 0,
        bullet,
      },
    }
  })
  const inset = (key: string, usualInset: number) =>
    int(
      last((node) => node.attrs[key]),
      usualInset,
    ) / EMU
  const upright = last((node) => node.attrs.vert)
  return {
    paragraphs,
    inset: [
      inset('lIns', 91_440),
      inset('tIns', 45_720),
      inset('rIns', 91_440),
      inset('bIns', 45_720),
    ],
    anchor: last((node) => node.attrs.anchor) ?? 't',
    wrap: last((node) => node.attrs.wrap) !== 'none',
    turn: upright === 'vert' || upright === 'eaVert' ? 90 : upright === 'vert270' ? 270 : 0,
  }
}

type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D

const heights = new Map<string, [rise: number, fall: number]>()
/** How far a font reaches above and below where its letters stand, in shares of its size. */
function reach(ctx: Ctx, face: string): [rise: number, fall: number] {
  const stack = fontStack(face)
  let own = heights.get(stack)
  if (!own) {
    const before = ctx.font
    ctx.font = `100px ${stack}`
    const { fontBoundingBoxAscent: rise, fontBoundingBoxDescent: fall } = ctx.measureText('x')
    ctx.font = before
    own = rise + fall > 50 ? [rise / 100, fall / 100] : [0.95, 0.25]
    heights.set(stack, own)
  }
  return own
}

interface Line {
  pieces: {
    run: TextRun
    text: string
    width: number
    /** a tab whose text stands left of its place, or around it */
    waits?: { place: number; align: string; from: number }
  }[]
  width: number
  height: number
  /** from the top of the line to where the letters stand */
  base: number
  paragraph: Paragraph
  first: boolean
  last: boolean
}

/** Where a line may end: after spaces and hyphens, and between signs of Chinese and Japanese. */
const breaks = (text: string) =>
  text.match(
    /\n|\t|[^\S\n\t]+|[\u3000-\u9fff\uf900-\ufaff\uff00-\uffef]|[^\s\u3000-\u9fff\uf900-\ufaff\uff00-\uffef-]+-*|-+/g,
  ) ?? []

function pick(ctx: Ctx, look: RunLook) {
  ctx.font = fontOf(look)
  ctx.letterSpacing = `${look.spread}px`
}

export function layLines(ctx: Ctx, paragraphs: Paragraph[], width: number): Line[] {
  const lines: Line[] = []
  for (const paragraph of paragraphs) {
    const { look } = paragraph
    const room = Math.max(4, width - look.left)
    let first = true
    let line: Line
    const start = (): Line => ({
      pieces: [],
      width: 0,
      height: 0,
      base: 0,
      paragraph,
      first,
      last: false,
    })
    const end = (last: boolean) => {
      while (line.pieces.length > 1 && !line.pieces.at(-1)!.text.trim())
        line.width -= line.pieces.pop()!.width
      line.pieces.forEach((piece, i) => {
        if (!piece.waits) return
        const rest = line.pieces.slice(i + 1)
        const end = rest.findIndex(({ text }) => text === '\t')
        const wide = (end < 0 ? rest : rest.slice(0, end)).reduce(
          (sum, { width }) => sum + width,
          0,
        )
        const { place, align, from } = piece.waits
        piece.width = Math.max(0, place - from - wide * (align === 'ctr' ? 0.5 : 1))
        line.width += piece.width
        // those after it have moved along
        for (const later of rest) if (later.waits) later.waits.from += piece.width
      })
      const looks = line.pieces.length ? line.pieces.map(({ run }) => run.look) : [paragraph.empty]
      const [rise, fall] = [0, 1].map((side) =>
        Math.max(...looks.map((each) => each.size * reach(ctx, each.face)[side])),
      )
      line.height = look.line < 0 ? -look.line : (rise + fall) * look.line
      // what is taken off or added is so above the letters
      line.base = look.line < 0 ? line.height * 0.8 : line.height - fall
      line.last = last
      lines.push(line)
      first = false
      line = start()
    }
    line = start()
    const free = () => room - (first ? look.indent : 0)
    for (const run of paragraph.runs) {
      pick(ctx, run.look)
      for (const word of breaks(run.text)) {
        if (word === '\n') {
          end(false)
          continue
        }
        if (word === '\t') {
          const at = look.left + (first ? look.indent : 0) + line.width
          const stop = look.tabs.find((tab) => tab.at > at + 0.5)
          const place = stop?.at ?? (Math.floor(at / look.tab + 0.001) + 1) * look.tab
          // what follows ends or has its middle there, which is known when the line is full
          const waits =
            stop && stop.align !== 'l' ? { place, align: stop.align, from: at } : undefined
          line.pieces.push({ run, text: '\t', width: waits ? 0 : place - at, waits })
          line.width += waits ? 0 : place - at
          continue
        }
        let text = word
        let wide = ctx.measureText(text).width
        const blank = !text.trim()
        if (line.width + wide > free() + 0.5 && line.pieces.length && !blank) {
          end(false)
          pick(ctx, run.look)
        }
        // one word that is wider than the box is cut where it has to be
        while (wide > free() + 0.5 && !blank && Array.from(text).length > 1) {
          const signs = Array.from(text)
          let keep = signs.length - 1
          while (keep > 1 && ctx.measureText(signs.slice(0, keep).join('')).width > free()) keep--
          const part = signs.slice(0, keep).join('')
          line.pieces.push({ run, text: part, width: ctx.measureText(part).width })
          line.width += line.pieces.at(-1)!.width
          end(false)
          pick(ctx, run.look)
          text = signs.slice(keep).join('')
          wide = ctx.measureText(text).width
        }
        const before = line.pieces.at(-1)
        // drawn as one, letters that belong together stay joined, as they must in Hindi and Arabic
        if (before && before.run === run && before.text !== '\t') {
          const both = before.text + text
          const widened = ctx.measureText(both).width
          line.width += widened - before.width
          before.text = both
          before.width = widened
        } else {
          line.pieces.push({ run, text, width: wide })
          line.width += wide
        }
      }
    }
    end(true)
  }
  return lines
}

/** Space before the first paragraph and after the last does not count. */
export function linesHeight(lines: Line[]): number {
  return lines.reduce((sum, line, i) => {
    const { look } = line.paragraph
    return (
      sum +
      line.height +
      (line.first && i ? look.before : 0) +
      (line.last && i < lines.length - 1 ? look.after : 0)
    )
  }, 0)
}

const RIGHT = /[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufeff]/
/** Pieces in the order they stand from left to right: foreign words among them keep their own. */
function fromRight<T extends { text: string }>(pieces: T[]): T[] {
  const out: T[] = []
  let foreign: T[] = []
  for (const piece of pieces) {
    if (/\p{L}|\d/u.test(piece.text) && !RIGHT.test(piece.text)) foreign.push(piece)
    else {
      out.push(...foreign.reverse(), piece)
      foreign = []
    }
  }
  // put down backwards here, they come out forwards
  return [...out, ...foreign.reverse()].reverse()
}

export interface Placed {
  text: string
  x: number
  y: number
  size: number
  /** how wide it was drawn, without the space after it */
  width: number
}

/** Draws from the top left corner of its box, which is where the canvas has its zero. */
export function drawBody(
  ctx: Ctx,
  body: TextBody,
  width: number,
  height: number,
  placed?: Placed[],
) {
  if (!body.paragraphs.some(({ runs }) => runs.length)) return
  ctx.save()
  ctx.letterSpacing = '0px'
  let [wide, high] = [width, height]
  if (body.turn) {
    ctx.translate(body.turn === 90 ? width : 0, body.turn === 90 ? 0 : height)
    ctx.rotate((body.turn * Math.PI) / 180)
    ;[wide, high] = [height, width]
  }
  const [left, top, right, bottom] = body.inset
  const room = wide - left - right
  // letters stand side by side here as PowerPoint sets them, without ligatures
  ctx.textRendering = 'optimizeSpeed'
  const lines = layLines(ctx, body.paragraphs, body.wrap ? room : Infinity)
  const full = linesHeight(lines)
  const rest = high - top - bottom - full
  let y = body.anchor === 'ctr' ? top + rest / 2 : body.anchor === 'b' ? top + rest : top
  const span = body.wrap ? room : Math.max(...lines.map((line) => line.width))
  // text that does not wrap goes out of its box on the side it is not held at
  const from = body.wrap
    ? left
    : left +
      (room - span) *
        (lines[0].paragraph.look.align === 'ctr'
          ? 0.5
          : lines[0].paragraph.look.align === 'r'
            ? 1
            : 0)
  ctx.textBaseline = 'alphabetic'
  ctx.textAlign = 'left'
  lines.forEach((line, i) => {
    const { look } = line.paragraph
    if (line.first && i) y += look.before
    const indent = line.first ? look.indent : 0
    const { bullet } = look
    const base = y + line.base
    const empty = span - look.left - line.width
    const { align } = look
    let x = from + look.left
    if (align === 'ctr') x += empty / 2
    else if (align === 'r') {
      x += empty
      // read from the right, the margin is on the right as well
      if (look.rtl) x -= look.left + (line.first && !bullet ? look.indent : 0)
    } else if (line.first && !bullet) x += indent
    if (bullet && line.first && line.pieces.length) {
      ctx.letterSpacing = '0px'
      const own = line.pieces[0].run.look
      ctx.font = fontOf({
        ...own,
        size: own.size * bullet.share,
        face: bullet.face ?? own.face,
        italic: false,
        raise: 0,
      })
      ctx.fillStyle = css(bullet.colour ?? own.colour)
      if (look.rtl) {
        ctx.textAlign = 'right'
        ctx.fillText(bullet.text, x + line.width - indent, base)
        ctx.textAlign = 'left'
      }
      const at = align === 'l' || align === 'just' ? from + look.left + indent : x + indent
      if (!look.rtl) ctx.fillText(bullet.text, at, base)
      // a number that is wider than its room pushes the text on
      if (!look.rtl) x = Math.max(x, at + ctx.measureText(bullet.text).width + own.size * 0.15)
    }
    const gaps =
      align === 'just' && !line.last
        ? line.pieces.reduce((sum, { text }) => sum + (text.trim().match(/ +/g)?.length ?? 0), 0)
        : 0
    const extra = gaps && empty > 0 ? empty / gaps : 0
    ctx.direction = look.rtl ? 'rtl' : 'ltr'
    const pieces = look.rtl ? fromRight(line.pieces) : line.pieces
    for (const { run, text, width: own } of pieces) {
      if (text === '\t') {
        x += own
        continue
      }
      pick(ctx, run.look)
      ctx.fillStyle = css(run.look.colour)
      const up = base - run.look.raise * run.look.size
      let covered = own
      if (extra) {
        ctx.wordSpacing = `${extra}px`
        covered = ctx.measureText(text).width
      }
      if (run.look.marked) {
        ctx.fillStyle = css(run.look.marked)
        ctx.fillRect(x, y + (line.height - run.look.size * 1.2) / 2, covered, run.look.size * 1.2)
        ctx.fillStyle = css(run.look.colour)
      }
      ctx.textAlign = look.rtl ? 'right' : 'left'
      ctx.fillText(text, look.rtl ? x + covered : x, up)
      // word by word, so that finding or redacting one lands on it exactly
      const words = look.rtl ? [text] : (text.match(/\s*\S+\s*/g) ?? [])
      let before = ''
      for (const word of words) {
        const from = before ? ctx.measureText(before).width : 0
        const width = look.rtl ? covered : ctx.measureText(before + word.trimEnd()).width - from
        placed?.push({ text: word, ...where(ctx, x + from, up), size: run.look.size, width })
        before += word
      }
      ctx.wordSpacing = '0px'
      ctx.textAlign = 'left'
      const thick = Math.max(0.5, run.look.size / 16)
      if (run.look.underline) ctx.fillRect(x, up + run.look.size * 0.1, covered, thick)
      if (run.look.strike) ctx.fillRect(x, up - run.look.size * 0.27, covered, thick)
      x += covered
    }
    y += line.height + (line.last ? look.after : 0)
  })
  ctx.restore()
}

function where(ctx: Ctx, x: number, y: number) {
  const at = ctx.getTransform().transformPoint({ x, y })
  return { x: at.x, y: at.y }
}
