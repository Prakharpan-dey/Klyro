import type { PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist'

/**
 * Finds words on a page and says exactly where each letter is.
 *
 * pdf.js reports runs of text with a width for the whole run, and guessing the
 * letters from that is wrong for almost every font: an "i" is not as wide as a
 * "W". For redaction a wrong guess leaves part of a name on show. So the
 * drawing instructions are followed here the way the renderer follows them,
 * with each letter's own width.
 *
 * Every box is a fraction of the page as the reader sees it, from its top left
 * corner, with rotation and cropping already taken into account.
 */

export interface SeenBox {
  x: number
  y: number
  w: number
  h: number
}

export interface TermMatch {
  term: string
  boxes: SeenBox[]
}

export interface PageFinds {
  matches: TermMatch[]
  /** terms that seem to be on the page in a form no box can be put on safely */
  unsure: string[]
}

type Matrix = [number, number, number, number, number, number]
/** left, top, right, bottom in points of the page as seen */
type Rect = [number, number, number, number]

export interface Letter {
  text: string
  rect: Rect
  /** where the letter starts and ends on its baseline */
  start: [number, number]
  end: [number, number]
  /** the size of the type here, in points */
  em: number
}

const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0]

/** `inner` happens first. */
const times = (outer: ArrayLike<number>, inner: ArrayLike<number>): Matrix => [
  outer[0] * inner[0] + outer[2] * inner[1],
  outer[1] * inner[0] + outer[3] * inner[1],
  outer[0] * inner[2] + outer[2] * inner[3],
  outer[1] * inner[2] + outer[3] * inner[3],
  outer[0] * inner[4] + outer[2] * inner[5] + outer[4],
  outer[1] * inner[4] + outer[3] * inner[5] + outer[5],
]

const at = (m: Matrix, x: number, y: number): [number, number] => [
  m[0] * x + m[2] * y + m[4],
  m[1] * x + m[3] * y + m[5],
]

function bounds(points: [number, number][]): Rect {
  const xs = points.map((p) => p[0])
  const ys = points.map((p) => p[1])
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]
}

interface Glyph {
  unicode: string
  width: number
  isSpace: boolean
  vmetric?: number[]
}

interface FontInfo {
  fontMatrix?: number[]
  vertical?: boolean
  isType3Font?: boolean
  defaultVMetrics?: number[]
  ascent?: number
  descent?: number
}

interface TextState {
  ctm: Matrix
  text: Matrix
  x: number
  y: number
  lineX: number
  lineY: number
  font: FontInfo
  size: number
  charSpacing: number
  wordSpacing: number
  scale: number
  leading: number
  rise: number
}

/** The letters in a set of drawing instructions, wherever they end up. */
function lettersIn(OPS: Record<string, number>, list: { fnArray: number[]; argsArray: unknown[] }) {
  let text = ''
  list.fnArray.forEach((fn, i) => {
    if (fn !== OPS.showText) return
    for (const glyph of (list.argsArray[i] as [(Glyph | number)[]])[0]) {
      if (typeof glyph !== 'number') text += glyph.unicode
    }
  })
  return text
}

/** Every letter of the page's own content, in the order it is drawn. */
export async function pageLetters(
  page: PDFPageProxy,
): Promise<{ letters: Letter[]; patterns: string[] }> {
  const { OPS } = await import('pdfjs-dist')
  const list = await page.getOperatorList()
  const letters: Letter[] = []
  // text used as wallpaper: it repeats, so it has no one place on the page
  const patterns: string[] = []

  const fonts = new Map<string, FontInfo>()
  const fontNamed = async (name: string) => {
    let font = fonts.get(name)
    if (!font) {
      const store = (name.startsWith('g_') ? page.commonObjs : page.objs) as {
        get: (id: string, done: (font: FontInfo) => void) => void
      }
      font = await new Promise<FontInfo>((done) => store.get(name, done))
      fonts.set(name, font)
    }
    return font
  }

  let s: TextState = {
    ctm: page.getViewport({ scale: 1 }).transform as Matrix,
    text: IDENTITY,
    x: 0,
    y: 0,
    lineX: 0,
    lineY: 0,
    font: {},
    size: 0,
    charSpacing: 0,
    wordSpacing: 0,
    scale: 1,
    leading: 0,
    rise: 0,
  }
  const saved: TextState[] = []
  const restore = () => {
    s = saved.pop() ?? s
  }
  const move = (x: number, y: number) => {
    s.x = s.lineX += x
    s.y = s.lineY += y
  }

  const show = (glyphs: (Glyph | number)[]) => {
    const { font, size } = s
    const unit = font.fontMatrix?.[0] ?? 0.001
    // a letter drawn by hand can be far taller than its stated size
    const widest = Math.max(0, ...glyphs.map((g) => (typeof g === 'number' ? 0 : g.width)))
    const em = font.isType3Font
      ? Math.max(Math.abs(size), Math.abs(widest * unit * size) * 1.5)
      : Math.abs(size)
    const up = Math.min(1.2, Math.max(0.95, font.ascent || 0)) * em
    const down = Math.max(-0.4, Math.min(-0.25, font.descent || 0)) * em
    const m = times(s.ctm, s.text)
    const stretch = Math.hypot(m[2], m[3])

    for (const glyph of glyphs) {
      if (typeof glyph === 'number') {
        const by = (glyph * size) / 1000
        if (font.vertical) s.y -= by
        else s.x -= by * s.scale
        continue
      }
      const spacing = s.charSpacing + (glyph.isSpace ? s.wordSpacing : 0)
      if (font.vertical) {
        const metric = glyph.vmetric ?? font.defaultVMetrics
        const drop = (metric ? -metric[0] : glyph.width) * unit * size
        const half = 0.6 * em
        letters.push({
          text: glyph.unicode,
          rect: bounds(
            [
              [s.x - half, s.y],
              [s.x + half, s.y],
              [s.x - half, s.y - Math.abs(drop) * 1.1],
              [s.x + half, s.y - Math.abs(drop) * 1.1],
            ].map(([x, y]) => at(m, x, y)),
          ),
          start: at(m, s.x, s.y),
          end: at(m, s.x, s.y - drop),
          em: em * stretch,
        })
        s.y -= drop + spacing
        continue
      }
      const width = glyph.width * unit * size * s.scale
      const base = s.y + s.rise
      // the curls above Hindi letters reach past the width the letter has
      const curls = /[\u0900-\u0903\u093a-\u094f]/.test(glyph.unicode)
      const over = curls ? 0.16 * em : 0
      const top = base + (curls ? Math.max(up, 1.25 * em) : up)
      letters.push({
        text: glyph.unicode,
        rect: bounds([
          at(m, s.x - over, base + down - over),
          at(m, s.x + width + over, base + down - over),
          at(m, s.x - over, top),
          at(m, s.x + width + over, top),
        ]),
        start: at(m, s.x, base),
        end: at(m, s.x + width, base),
        em: em * stretch,
      })
      s.x += width + spacing * s.scale
    }
  }

  let inAnnotation = 0
  for (let i = 0; i < list.fnArray.length; i++) {
    const fn = list.fnArray[i]
    const args = (list.argsArray[i] ?? []) as never[]
    // notes and form fields are looked up by what they hold, not how they look
    if (fn === OPS.beginAnnotation) inAnnotation++
    else if (fn === OPS.endAnnotation) inAnnotation--
    if (inAnnotation > 0) continue

    switch (fn) {
      case OPS.save:
      case OPS.beginGroup:
        saved.push({ ...s })
        break
      case OPS.restore:
      case OPS.endGroup:
      case OPS.paintFormXObjectEnd:
        restore()
        break
      case OPS.transform:
        s.ctm = times(s.ctm, args)
        break
      case OPS.paintFormXObjectBegin:
        saved.push({ ...s })
        if (args[0]) s.ctm = times(s.ctm, args[0])
        break
      case OPS.beginText:
        s.text = IDENTITY
        s.x = s.y = s.lineX = s.lineY = 0
        break
      case OPS.setTextMatrix:
        s.text = [...((args.length === 1 ? args[0] : args) as number[])] as Matrix
        s.x = s.y = s.lineX = s.lineY = 0
        break
      case OPS.moveText:
        move(args[0], args[1])
        break
      case OPS.setLeadingMoveText:
        s.leading = args[1]
        move(args[0], args[1])
        break
      case OPS.setLeading:
        s.leading = -args[0]
        break
      case OPS.nextLine:
        move(0, s.leading)
        break
      case OPS.setFont:
        s.font = await fontNamed(args[0])
        s.size = args[1]
        break
      case OPS.setGState:
        for (const [key, value] of args[0] as [string, [string, number]][]) {
          if (key !== 'Font') continue
          s.font = await fontNamed(value[0])
          s.size = value[1]
        }
        break
      case OPS.setCharSpacing:
        s.charSpacing = args[0]
        break
      case OPS.setWordSpacing:
        s.wordSpacing = args[0]
        break
      case OPS.setHScale:
        s.scale = args[0] / 100
        break
      case OPS.setTextRise:
        s.rise = args[0]
        break
      case OPS.showText:
        show(args[0])
        break
      case OPS.setFillColorN:
      case OPS.setStrokeColorN: {
        const [kind, , tile] = args as unknown[]
        if (kind === 'TilingPattern' && tile) {
          patterns.push(lettersIn(OPS, tile as Parameters<typeof lettersIn>[1]))
        }
        break
      }
    }
  }
  return { letters, patterns }
}

/* ---------- matching ---------- */

// two characters Unicode promises never to use for text
/** A small gap that may be a space, or only wide spacing between letters. */
const GAP = '\uFDD0'
/** A line that ended in a hyphen. */
const BROKEN = '\uFDD1'

/** Case, accents and joined letters should not hide a name. */
const plain = (text: string) =>
  text
    .normalize('NFKD')
    .replace(/[\u0300-\u036f\u200b-\u200d\u2060\ufeff]/g, '')
    .toLowerCase()

/** A pattern for one term, or nothing when it has no letters in it. */
function patternFor(term: string): RegExp | undefined {
  const words = plain(term).split(/\s+/).filter(Boolean)
  if (!words.length) return undefined
  const joint = `(?:${GAP}|[-\\u00ad\\u2010]?${BROKEN})*`
  const between = `[\\s${GAP}${BROKEN}]*`
  const letters = (word: string) =>
    [...word].map((c) => c.replace(/[.*+?^${}()|[\]\\/-]/g, '\\$&')).join(joint)
  return new RegExp(words.map(letters).join(between), 'g')
}

/** The page as one string, and which letter each character came from. */
function readable(letters: Letter[]) {
  let text = ''
  const from: number[] = []
  const add = (piece: string, index: number) => {
    text += piece
    for (let i = 0; i < piece.length; i++) from.push(index)
  }
  let last: Letter | undefined
  letters.forEach((letter, index) => {
    const piece = plain(letter.text)
    if (!piece) return
    if (!piece.trim()) {
      add(' ', -1)
      return
    }
    if (last) {
      const gap = Math.hypot(letter.start[0] - last.end[0], letter.start[1] - last.end[1])
      const em = Math.max(last.em, letter.em)
      if (gap > em) add(/[-\u00ad\u2010]$/.test(text) ? BROKEN : ' ', -1)
      else if (gap > em * 0.15) add(GAP, -1)
    }
    add(piece, index)
    last = letter
  })
  return { text, from }
}

/** One box per stretch of a line, so a term over two lines gets two. */
function joined(rects: Rect[]): Rect[] {
  const out: Rect[] = []
  for (const r of rects) {
    const last = out.at(-1)
    if (last) {
      const both: Rect = [
        Math.min(last[0], r[0]),
        Math.min(last[1], r[1]),
        Math.max(last[2], r[2]),
        Math.max(last[3], r[3]),
      ]
      const level = both[3] - both[1] <= Math.max(last[3] - last[1], r[3] - r[1]) * 1.3
      const upright = both[2] - both[0] <= Math.max(last[2] - last[0], r[2] - r[0]) * 1.3
      if (level || upright) {
        out[out.length - 1] = both
        continue
      }
    }
    out.push(r)
  }
  return out
}

/** Letters and digits alone: "4111-1111 2222" and "411111112222" are one number. */
const compact = (text: string) => plain(text).replace(/[^\p{L}\p{N}\p{M}]/gu, '')

/**
 * Shorter terms than this turn up by accident once the spaces are gone: "them"
 * is in "the mill". Longer ones hardly ever do, and covering a few letters too
 * many is the better mistake.
 */
const LONG_ENOUGH = 5

export interface Term {
  term: string
  strict: RegExp
  bare: string
  /** may be matched on its letters alone */
  long: boolean
}

export function readTerm(term: string): Term | undefined {
  const strict = patternFor(term)
  if (!strict) return undefined
  const bare = compact(term)
  return { term, strict, bare, long: [...bare].length >= LONG_ENOUGH }
}

/** Whether a piece of text holds the term, however it is spaced or punctuated. */
export function says({ strict, bare, long }: Term, text: string): boolean {
  return plain(text).search(strict) !== -1 || (long && compact(text).includes(bare))
}

/** The letters in this order as one string without spaces or punctuation. */
function squeezed(letters: Letter[], order: number[]) {
  let text = ''
  const from: number[][] = []
  let last: { letter: Letter; bare: string; used: number[] } | undefined
  for (const index of order) {
    const letter = letters[index]
    const bare = compact(letter.text)
    if (!bare) continue
    if (last?.bare === bare) {
      // printed twice in nearly the same spot, to look bold
      const width = Math.hypot(letter.end[0] - letter.start[0], letter.end[1] - letter.start[1])
      const shift = Math.hypot(
        letter.start[0] - last.letter.start[0],
        letter.start[1] - last.letter.start[1],
      )
      if (shift < width * 0.4) {
        last.used.push(index)
        continue
      }
    }
    const used = [index]
    text += bare
    for (let i = 0; i < bare.length; i++) from.push(used)
    last = { letter, bare, used }
  }
  return { text, from }
}

/** The letters line by line and left to right, whatever order they were drawn in. */
function linesOf(letters: Letter[]): number[][] {
  const placed = letters
    .map((letter, index) => {
      const angle = Math.atan2(letter.end[1] - letter.start[1], letter.end[0] - letter.start[0])
      // text at another angle is on another line
      const turn = Math.round((angle * 180) / Math.PI)
      const [x, y] = letter.start
      return {
        index,
        turn,
        em: letter.em,
        along: x * Math.cos(angle) + y * Math.sin(angle),
        across: y * Math.cos(angle) - x * Math.sin(angle),
      }
    })
    .filter(({ index }) => compact(letters[index].text))
    .sort((a, b) => a.turn - b.turn || a.across - b.across)

  const lines: (typeof placed)[] = []
  for (const item of placed) {
    const line = lines.at(-1)
    const near = line?.at(-1)
    if (line && near?.turn === item.turn && item.across - near.across < item.em * 0.2) {
      line.push(item)
    } else lines.push([item])
  }
  return lines.flatMap((line) => {
    line.sort((a, b) => a.along - b.along)
    // a gap this wide is the next column
    const parts: number[][] = [[]]
    line.forEach((item, i) => {
      if (i && item.along - line[i - 1].along > item.em * 3) parts.push([])
      parts.at(-1)!.push(item.index)
    })
    return parts
  })
}

/** Which letters each occurrence of a term is made of. */
export function matchLetters(
  letters: Letter[],
  wanted: string,
): { rects: Rect[][]; unsure: boolean } {
  const term = readTerm(wanted)
  if (!term) return { rects: [], unsure: false }

  const covered = new Set<number>()
  const rects: Rect[][] = []
  const take = (used: number[]) => {
    if (used.every((i) => covered.has(i))) return
    used.forEach((i) => covered.add(i))
    rects.push(joined(used.map((i) => letters[i].rect)))
  }

  const { text, from } = readable(letters)
  for (const match of text.matchAll(term.strict)) {
    const used = new Set(from.slice(match.index, match.index + match[0].length))
    used.delete(-1)
    take([...used])
  }

  let unsure = false
  if (term.bare) {
    // once as drawn, which follows a word onto the next line, and once as laid
    // out, which puts letters drawn in any other order back in place
    for (const order of [letters.map((_, i) => i), ...linesOf(letters)]) {
      const row = squeezed(letters, order)
      for (let at = 0; (at = row.text.indexOf(term.bare, at)) !== -1; at += term.bare.length) {
        const used = [...new Set(row.from.slice(at, at + term.bare.length).flat())]
        if (term.long) take(used)
        else if (!used.every((i) => covered.has(i))) unsure = true
      }
    }
  }
  return { rects, unsure }
}

const overlaps = (a: Rect, b: Rect) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3]

/** Everything a note, link or form field says, seen or not. */
function annotationText(a: Record<string, unknown>): string {
  const inner = (value: unknown) => (value as { str?: string } | undefined)?.str
  return [
    a.fieldValue,
    a.textContent,
    a.url,
    a.unsafeUrl,
    a.alternativeText,
    inner(a.contentsObj),
    inner(a.titleObj),
    inner(a.richText),
  ]
    .flat()
    .filter((value): value is string => typeof value === 'string')
    .join('\n')
}

/** A little more than the letters, so soft edges and overhangs are inside too; large type gets more. */
const PAD = 1.5

/** Every place on one page that says one of the terms. */
export async function findOnPage(
  doc: PDFDocumentProxy,
  index: number,
  terms: string[],
): Promise<PageFinds> {
  const page = await doc.getPage(index + 1)
  const view = page.getViewport({ scale: 1 })
  const { letters, patterns } = await pageLetters(page)
  const content = await page.getTextContent()
  const annotations = (await page.getAnnotations()) as Record<string, unknown>[]
  const found: TermMatch[] = []
  const unsure = new Set<string>()

  const seen = (rects: Rect[]): SeenBox[] =>
    rects.map(([x0, y0, x1, y1]) => {
      const pad = Math.max(PAD, Math.min(x1 - x0, y1 - y0) * 0.06)
      return {
        x: (x0 - pad) / view.width,
        y: (y0 - pad) / view.height,
        w: (x1 - x0 + pad * 2) / view.width,
        h: (y1 - y0 + pad * 2) / view.height,
      }
    })

  const copied = content.items.map((item) => ('str' in item ? item.str : '')).join(' ')

  for (const term of terms) {
    const wanted = readTerm(term)
    if (!wanted) continue
    const before = found.length

    const { rects: matches, unsure: broken } = matchLetters(letters, term)
    for (const rects of matches) found.push({ term, boxes: seen(rects) })
    if (broken || patterns.some((text) => says(wanted, text))) unsure.add(term)

    // A second opinion from the text a reader would copy. It puts right-to-left
    // writing in reading order, which the drawing order is not. Its letters
    // cannot be told apart, so the whole run is covered.
    const covered = matches.flat()
    for (const item of content.items) {
      if (!('str' in item) || !says(wanted, item.str)) continue
      const m = times(view.transform, item.transform)
      const size = Math.hypot(m[2], m[3]) || 1
      const along = Math.hypot(m[0], m[1]) || 1
      const height = (item.height || size) / size
      const width = item.width / along
      const rect = bounds([
        at(m, 0, -0.3 * height),
        at(m, width, -0.3 * height),
        at(m, 0, height),
        at(m, width, height),
      ])
      if (!covered.some((r) => overlaps(r, rect))) found.push({ term, boxes: seen([rect]) })
    }

    for (const a of annotations) {
      if (!says(wanted, annotationText(a))) continue
      const [x0, y0, x1, y1] = a.rect as number[]
      const m = view.transform as Matrix
      found.push({ term, boxes: seen([bounds([at(m, x0, y0), at(m, x1, y1)])]) })
    }

    if (found.length === before && says(wanted, copied)) unsure.add(term)
  }

  page.cleanup()
  return { matches: found, unsure: [...unsure] }
}
