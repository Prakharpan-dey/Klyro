/**
 * A formula as a picture. Browsers do not let a picture be saved that has a
 * piece of a page in it, so the letters, lines and drawn signs of the finished
 * formula are read off the page one by one and drawn again.
 */

interface Letters {
  kind: 'text'
  text: string
  x: number
  /** where the letters stand */
  y: number
  size: number
  family: string
  weight: number
  style: string
  colour: string
}
interface Box {
  kind: 'box'
  x: number
  y: number
  width: number
  height: number
  colour: string
  dashed?: boolean
}
interface Drawn {
  kind: 'path'
  /** path data in its own small world, and how that lies on the page */
  d: string
  matrix: [number, number, number, number, number, number]
  /** what shows of it; long signs are cut off by what holds them */
  clip?: DOMRect
  colour: string
  /** width of the line; nothing for a filled shape */
  line?: number
}
type Piece = (Letters | Box | Drawn) & {
  /** the number of a formula, which stands at the edge of the page */
  tag?: boolean
}

const solid = (colour: string) => colour !== 'transparent' && !/^rgba\(.*, 0\)$/.test(colour)

let pen: CanvasRenderingContext2D | null
function rise(font: string): number {
  pen ??= document.createElement('canvas').getContext('2d')
  pen!.font = font
  return pen!.measureText('x').fontBoundingBoxAscent
}
const fontOf = ({ style, weight, size, family }: Letters) =>
  `${style} ${weight} ${size}px ${family}`

function holder(element: Element, top: Element): DOMRect | undefined {
  for (let at = element.parentElement; at && at !== top; at = at.parentElement) {
    if (getComputedStyle(at).overflowX === 'hidden') return at.getBoundingClientRect()
  }
  return undefined
}

function readPieces(shown: HTMLElement): Piece[] {
  const root = shown.querySelector<HTMLElement>('.katex-html')
  if (!root) throw new Error('There is no formula yet')
  const out: Piece[] = []
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT)
  while (walker.nextNode()) {
    const node = walker.currentNode
    const holderOf = node instanceof Element ? node : node.parentElement!
    const tag = Boolean(holderOf.closest('.katex-tag, .eqn-no'))
    const add = (piece: Piece) => void out.push(tag ? { ...piece, tag } : piece)
    if (node instanceof Text) {
      // KaTeX props some boxes open with signs that have no width
      const text = node.data.replace(/[\u200b\u2060]/g, '')
      if (!text.trim()) continue
      const range = document.createRange()
      range.selectNodeContents(node)
      const [rect] = range.getClientRects()
      if (!rect) continue
      const look = getComputedStyle(node.parentElement!)
      const piece: Letters = {
        kind: 'text',
        text,
        x: rect.left,
        y: 0,
        size: Number.parseFloat(look.fontSize),
        family: look.fontFamily,
        weight: Number(look.fontWeight),
        style: look.fontStyle,
        colour: look.color,
      }
      piece.y = rect.top + rise(fontOf(piece))
      // some bold letters are thin ones with a shadow close by
      const shadow = /(-?[\d.]+)px (-?[\d.]+)px/.exec(look.textShadow)
      if (shadow) add({ ...piece, x: piece.x + Number(shadow[1]), y: piece.y + Number(shadow[2]) })
      add(piece)
    } else if (node instanceof HTMLElement) {
      const look = getComputedStyle(node)
      const { left, top, right, bottom, width, height } = node.getBoundingClientRect()
      if (solid(look.backgroundColor))
        add({ kind: 'box', x: left, y: top, width, height, colour: look.backgroundColor })
      const side = (name: 'Top' | 'Right' | 'Bottom' | 'Left') =>
        look[`border${name}Style`] === 'none' || !solid(look[`border${name}Color`])
          ? 0
          : Number.parseFloat(look[`border${name}Width`])
      const [t, r, b, l] = [side('Top'), side('Right'), side('Bottom'), side('Left')]
      if (t)
        add({
          kind: 'box',
          x: left,
          y: top,
          width,
          height: t,
          colour: look.borderTopColor,
          dashed: look.borderTopStyle === 'dashed',
        })
      if (b)
        add({
          kind: 'box',
          x: left,
          y: bottom - b,
          width,
          height: b,
          colour: look.borderBottomColor,
          dashed: look.borderBottomStyle === 'dashed',
        })
      if (l)
        add({
          kind: 'box',
          x: left,
          y: top,
          width: l,
          height,
          colour: look.borderLeftColor,
          dashed: look.borderLeftStyle === 'dashed',
        })
      if (r)
        add({
          kind: 'box',
          x: right - r,
          y: top,
          width: r,
          height,
          colour: look.borderRightColor,
          dashed: look.borderRightStyle === 'dashed',
        })
    } else if (node instanceof SVGPathElement || node instanceof SVGLineElement) {
      const at = node.getScreenCTM()
      if (!at) continue
      const look = getComputedStyle(node)
      const line = node instanceof SVGLineElement
      const d = line
        ? `M${node.x1.baseVal.value} ${node.y1.baseVal.value}L${node.x2.baseVal.value} ${node.y2.baseVal.value}`
        : (node.getAttribute('d') ?? '')
      add({
        kind: 'path',
        d,
        matrix: [at.a, at.b, at.c, at.d, at.e, at.f],
        clip: holder(node, root),
        colour: line ? look.stroke : look.fill,
        line: line ? Number.parseFloat(look.strokeWidth) || 1 : undefined,
      })
    }
  }
  return out
}

/** How far the ink of the whole thing goes. */
function bounds(pieces: Piece[]) {
  let [left, top, right, bottom] = [Infinity, Infinity, -Infinity, -Infinity]
  const add = (x0: number, y0: number, x1: number, y1: number) => {
    left = Math.min(left, x0)
    top = Math.min(top, y0)
    right = Math.max(right, x1)
    bottom = Math.max(bottom, y1)
  }
  for (const piece of pieces) {
    if (piece.kind === 'box') add(piece.x, piece.y, piece.x + piece.width, piece.y + piece.height)
    else if (piece.kind === 'text') {
      rise(fontOf(piece))
      const ink = pen!.measureText(piece.text)
      add(
        piece.x - ink.actualBoundingBoxLeft,
        piece.y - ink.actualBoundingBoxAscent,
        piece.x + ink.actualBoundingBoxRight,
        piece.y + ink.actualBoundingBoxDescent,
      )
    } else if (piece.clip) add(piece.clip.left, piece.clip.top, piece.clip.right, piece.clip.bottom)
  }
  return { left, top, right, bottom }
}

/** A line as its dashes, or as one piece. */
function dashes({ x, y, width, height, dashed }: Box): [number, number, number, number][] {
  if (!dashed) return [[x, y, width, height]]
  const lying = width > height
  const [long, thick] = lying ? [width, height] : [height, width]
  // it begins and ends with a dash
  const count = Math.max(1, Math.round((long / thick / 3 + 1) / 2) * 2 - 1)
  const part = long / count
  return Array.from({ length: Math.ceil(count / 2) }, (_, i) =>
    lying ? [x + i * 2 * part, y, part, thick] : [x, y + i * 2 * part, thick, part],
  )
}

export interface PictureLook {
  ground?: string
  /** height of the letters, in pixels */
  size: number
  room: number
}

/** The number of a formula moves next to it: how far off it stands depends on the window. */
function bringTags(pieces: Piece[], gap: number) {
  const rest = pieces.filter((piece) => !piece.tag)
  const tags = pieces.filter((piece) => piece.tag)
  if (!rest.length || !tags.length) return
  const move = bounds(rest).right + gap - bounds(tags).left
  for (const tag of tags) {
    if (tag.kind === 'path') tag.matrix[4] += move
    else tag.x += move
  }
}

function plan(shown: HTMLElement, { size, room }: PictureLook) {
  const pieces = readPieces(shown)
  const now = Number.parseFloat(getComputedStyle(shown).fontSize)
  bringTags(pieces, now * 2)
  const { left, top, right, bottom } = bounds(pieces)
  if (!(right > left && bottom > top))
    throw new Error('There is nothing in this formula that can be seen')
  const scale = size / now
  return {
    pieces,
    scale,
    x: room - left * scale,
    y: room - top * scale,
    width: Math.ceil((right - left) * scale + room * 2),
    height: Math.ceil((bottom - top) * scale + room * 2),
  }
}

export async function formulaPng(
  shown: HTMLElement,
  look: PictureLook,
  sharp: number,
): Promise<Blob> {
  await document.fonts.ready
  const { pieces, scale, x, y, width, height } = plan(shown, look)
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(width * sharp)
  canvas.height = Math.round(height * sharp)
  if (Math.max(canvas.width, canvas.height) > 16_000)
    throw new Error('The picture would be too large. Choose a smaller size')
  const ctx = canvas.getContext('2d')!
  if (look.ground) {
    ctx.fillStyle = look.ground
    ctx.fillRect(0, 0, canvas.width, canvas.height)
  }
  ctx.setTransform(sharp * scale, 0, 0, sharp * scale, x * sharp, y * sharp)
  for (const piece of pieces) {
    ctx.fillStyle = piece.colour
    if (piece.kind === 'box') for (const part of dashes(piece)) ctx.fillRect(...part)
    else if (piece.kind === 'text') {
      ctx.font = fontOf(piece)
      ctx.fillText(piece.text, piece.x, piece.y)
    } else {
      ctx.save()
      if (piece.clip) {
        ctx.beginPath()
        ctx.rect(piece.clip.x, piece.clip.y, piece.clip.width, piece.clip.height)
        ctx.clip()
      }
      ctx.transform(...piece.matrix)
      const path = new Path2D(piece.d)
      if (piece.line === undefined) ctx.fill(path)
      else {
        ctx.strokeStyle = piece.colour
        ctx.lineWidth = piece.line
        ctx.stroke(path)
      }
      ctx.restore()
    }
  }
  const blob = await new Promise<Blob | null>((made) => canvas.toBlob(made, 'image/png'))
  if (!blob) throw new Error('This browser could not make the picture')
  return blob
}

const asData = (blob: Blob) =>
  new Promise<string>((done, failed) => {
    const reader = new FileReader()
    reader.onload = () => done(String(reader.result))
    reader.onerror = () => failed(reader.error)
    reader.readAsDataURL(blob)
  })

/** The fonts that these letters need, packed into the picture. */
async function fontRules(pieces: Piece[]): Promise<string> {
  const key = (family: string, weight: number, style: string) =>
    `${family} ${weight > 500 ? 700 : 400} ${style}`
  const used = new Set(
    pieces.flatMap((piece) => {
      const family = piece.kind === 'text' ? /KaTeX_\w+/.exec(piece.family)?.[0] : undefined
      return piece.kind === 'text' && family ? [key(family, piece.weight, piece.style)] : []
    }),
  )
  const found: Promise<string>[] = []
  for (const sheet of document.styleSheets) {
    for (const rule of sheet.cssRules) {
      if (!(rule instanceof CSSFontFaceRule)) continue
      const get = (name: string) => rule.style.getPropertyValue(name).replace(/["']/g, '')
      const weight = get('font-weight') === 'bold' ? 700 : Number(get('font-weight')) || 400
      const style = get('font-style') || 'normal'
      // the smallest ones are written into the styles, the others are files
      const url = /url\((data:font\/woff2[^)]+|[^)]+\.woff2)\)/.exec(get('src'))?.[1]
      if (!url || !used.delete(key(get('font-family'), weight, style))) continue
      const data = url.startsWith('data:')
        ? Promise.resolve(url)
        : fetch(new URL(url, sheet.href ?? location.href))
            .then((answer) => answer.blob())
            .then(asData)
      found.push(
        data.then(
          (packed) =>
            `@font-face{font-family:${get('font-family')};font-weight:${weight};font-style:${style};src:url(${packed})}`,
        ),
      )
    }
  }
  return (await Promise.all(found)).join('')
}

const n = (value: number) => String(Number(value.toFixed(3)))
const escape = (text: string) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

export async function formulaSvg(shown: HTMLElement, look: PictureLook): Promise<string> {
  await document.fonts.ready
  const { pieces, scale, x, y, width, height } = plan(shown, look)
  const parts = pieces.map((piece, i) => {
    if (piece.kind === 'box')
      return dashes(piece)
        .map(
          ([left, top, wide, high]) =>
            `<rect x="${n(left)}" y="${n(top)}" width="${n(wide)}" height="${n(high)}" fill="${piece.colour}"/>`,
        )
        .join('')
    if (piece.kind === 'text')
      return `<text x="${n(piece.x)}" y="${n(piece.y)}" font-family="${escape(piece.family)}" font-size="${n(piece.size)}"${piece.weight === 400 ? '' : ` font-weight="${piece.weight}"`}${piece.style === 'normal' ? '' : ` font-style="${piece.style}"`} fill="${piece.colour}">${escape(piece.text)}</text>`
    const drawn = `<path transform="matrix(${piece.matrix.join(' ')})" d="${piece.d}" ${
      piece.line === undefined
        ? `fill="${piece.colour}"`
        : `stroke="${piece.colour}" stroke-width="${piece.line}"`
    }/>`
    const { clip } = piece
    if (!clip) return drawn
    return `<clipPath id="c${i}"><rect x="${n(clip.x)}" y="${n(clip.y)}" width="${n(clip.width)}" height="${n(clip.height)}"/></clipPath><g clip-path="url(#c${i})">${drawn}</g>`
  })
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><style>${await fontRules(pieces)}</style>${
    look.ground ? `<rect width="100%" height="100%" fill="${look.ground}"/>` : ''
  }<g transform="translate(${n(x)} ${n(y)}) scale(${n(scale)})">${parts.join('')}</g></svg>\n`
}
