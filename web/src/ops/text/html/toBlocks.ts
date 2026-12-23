import type { Align, Block, ListItem, Span } from '../../office/markdown'
import { webAddress } from '../markdown/parse'
import { EMPTY, gridOf, isLayout } from './grid'
import { plainText } from './toText'
import { findElement, isBlock, isHidden, readHtml, type HtmlElement, type HtmlNode } from './read'

/**
 * What a page says, as the same blocks Markdown is read into. Only plain,
 * harmless things have a place there, so anything else leaves its words.
 */

type Style = Pick<Span, 'bold' | 'italic' | 'strike' | 'code' | 'href' | 'title' | 'link'>

export interface HtmlBlocksOptions {
  pictures: boolean
}

/** Bold, italic and struck through by their tag or, from Google Docs and Word, by their style. */
function styleOf({ tag, attrs }: HtmlElement, before: Style): Style {
  const style: Style = { ...before }
  if (tag === 'b' || tag === 'strong') style.bold = true
  if (tag === 'i' || tag === 'em' || tag === 'cite' || tag === 'dfn' || tag === 'var')
    style.italic = true
  if (tag === 's' || tag === 'del' || tag === 'strike') style.strike = true
  if (tag === 'code' || tag === 'kbd' || tag === 'samp' || tag === 'tt') style.code = true
  const css = attrs.style
  if (css) {
    const weight = /(?:^|;)\s*font-weight\s*:\s*(\w+)/i.exec(css)?.[1].toLowerCase()
    // Google Docs puts a whole document into <b style="font-weight:normal">
    if (weight) style.bold = weight === 'bold' || weight === 'bolder' || Number(weight) >= 600
    const slant = /(?:^|;)\s*font-style\s*:\s*(\w+)/i.exec(css)?.[1].toLowerCase()
    if (slant) style.italic = slant === 'italic' || slant === 'oblique'
    if (/text-decoration[\w-]*\s*:[^;]*line-through/i.test(css)) style.strike = true
  }
  return style
}

/** A link can hold whole blocks, and goes on inside them. */
const linkOf = ({ href, title, link }: Style): Style =>
  href === undefined ? {} : { href, title, link }

class Collector {
  readonly blocks: Block[] = []
  private spans: Span[] = []
  private links = 0
  private readonly pictures: boolean
  constructor(pictures: boolean) {
    this.pictures = pictures
  }

  /** ends the paragraph being gathered */
  end() {
    const spans = tidy(this.spans)
    this.spans = []
    if (spans.length) this.blocks.push({ kind: 'paragraph', spans })
  }

  walk(nodes: HtmlNode[], style: Style = {}) {
    for (let i = 0; i < nodes.length; i++) {
      const node = nodes[i]
      if (typeof node !== 'string' && wordLevel(node)) {
        const items: HtmlElement[] = []
        for (; i < nodes.length; i++) {
          const next = nodes[i]
          if (typeof next === 'string' ? next.trim() : !wordLevel(next)) break
          if (typeof next !== 'string') items.push(next)
        }
        i--
        this.end()
        this.wordList(items)
        continue
      }
      if (typeof node === 'string') this.spans.push({ text: node, ...clean(style) })
      else if (!isHidden(node)) this.element(node, style)
    }
  }

  private inside(node: HtmlElement, style: Style = {}): Block[] {
    const inner = new Collector(this.pictures)
    inner.links = this.links + 1000
    inner.walk(node.children, style)
    inner.end()
    return inner.blocks
  }

  /** the words of something that can only be one line, such as a heading or a cell */
  private line(node: HtmlElement, style: Style = {}): Span[] {
    const spans: Span[] = []
    const gather = (blocks: Block[]) => {
      for (const block of blocks) {
        if (spans.length) spans.push({ text: ' ' })
        if (block.kind === 'heading' || block.kind === 'paragraph') spans.push(...block.spans)
        else if (block.kind === 'code')
          spans.push({ text: block.text.replace(/\s+/g, ' '), code: true })
        else if (block.kind === 'quote') gather(block.children)
        else if (block.kind === 'list') for (const { children } of block.items) gather(children)
        else if (block.kind === 'table') {
          for (const cell of [block.head, ...block.rows].flat()) spans.push(...cell, { text: ' ' })
        }
      }
    }
    gather(this.inside(node, style))
    return tidy(spans.map((span) => (span.breaks ? { text: ' ' } : span)))
  }

  private element(node: HtmlElement, given: Style) {
    const { tag, attrs, children } = node
    const style = styleOf(node, given)
    if (/^h[1-6]$/.test(tag)) {
      this.end()
      // headings are bold already, and pages often say so twice
      const spans = this.line(node, linkOf(given)).map((span) => ({ ...span, bold: undefined }))
      const level = Number(tag[1]) as 1 | 2 | 3 | 4 | 5 | 6
      if (spans.length) this.blocks.push({ kind: 'heading', level, spans })
    } else if (tag === 'br') this.spans.push({ text: '', breaks: true })
    else if (tag === 'hr') {
      this.end()
      this.blocks.push({ kind: 'rule' })
    } else if (tag === 'img') {
      const src = this.pictures && attrs.src ? pictureAddress(attrs.src) : undefined
      const text = (attrs.alt ?? '').replace(/\s+/g, ' ').trim()
      if (src) {
        const { href, link } = style
        const title = attrs.title?.trim()
        const inLink = href !== undefined ? { href, link, title: style.title } : title && { title }
        this.spans.push({ text, picture: true, src, ...inLink })
      }
    } else if (tag === 'a') {
      const href = attrs.href === undefined ? undefined : webAddress(attrs.href)
      const title = attrs.title?.trim()
      this.walk(children, href ? { ...style, href, title, link: ++this.links } : style)
    } else if (tag === 'pre') {
      this.end()
      const text = exactText(node).replace(/^\n|\n$/g, '')
      const named = findElement(node, 'code')?.attrs.class ?? attrs.class ?? ''
      const language = /(?:^|\s)(?:language|lang|highlight-source)-([^\s`]+)/.exec(named)?.[1]
      this.blocks.push({ kind: 'code', text, ...(language && { language }) })
    } else if (tag === 'blockquote') {
      this.end()
      const inner = this.inside(node, linkOf(given))
      if (inner.length) this.blocks.push({ kind: 'quote', children: inner })
    } else if (tag === 'ul' || tag === 'ol' || tag === 'menu') {
      this.end()
      this.list(node)
    } else if (tag === 'table') {
      this.end()
      this.table(node)
    } else if (tag === 'q') {
      this.spans.push({ text: '“', ...clean(style) })
      this.walk(children, style)
      this.spans.push({ text: '”', ...clean(style) })
    } else if (tag === 'sup' || tag === 'sub') {
      // Markdown has no sign for it, and 10 to the 6 must not become 106
      const words = plainText(node).trim()
      if (words) this.spans.push({ text: `<${tag}>`, html: true, ...linkOf(style) })
      this.walk(children, style)
      if (words) this.spans.push({ text: `</${tag}>`, html: true, ...linkOf(style) })
    } else if (tag === 'input' || tag === 'button' || tag === 'textarea') {
      if (tag !== 'input') this.walk(children, style)
    } else if (isBlock(node)) {
      this.end()
      this.walk(children, style)
      this.end()
    } else this.walk(children, style)
  }

  private list(node: HtmlElement) {
    const items: ListItem[] = []
    let tight = true
    for (const child of node.children) {
      if (typeof child === 'string') {
        if (child.trim())
          items.push({ children: [{ kind: 'paragraph', spans: tidy([{ text: child }]) }] })
        continue
      }
      if (isHidden(child)) continue
      if (child.tag !== 'li' && (child.tag === 'ul' || child.tag === 'ol') && items.length) {
        // a list right inside a list belongs to the item above it, as it looks on the page
        items.at(-1)!.children.push(...this.inside({ tag: 'div', attrs: {}, children: [child] }))
        continue
      }
      const box = checkbox(child)
      const children = this.inside(child)
      if (children.filter(({ kind }) => kind !== 'list').length > 1) tight = false
      items.push(box === undefined ? { children } : { checked: box, children })
    }
    if (!items.length) return
    const ordered = node.tag === 'ol'
    const start = ordered
      ? Math.max(
          0,
          Number.parseInt(firstItem(node)?.attrs.value ?? node.attrs.start ?? '1', 10) || 0,
        )
      : 0
    this.blocks.push({ kind: 'list', ordered, start, tight, items })
  }

  private table(node: HtmlElement) {
    const { rows, above } = gridOf(node)
    for (const each of above) this.walk([each])
    this.end()
    if (isLayout(node, rows)) {
      // it only puts things in their place; a cell that is there twice is said once
      for (const cell of new Set(rows.flat())) this.blocks.push(...this.inside(cell))
      return
    }
    const align = rows[0].map((_, i): Align => {
      const cell = rows.find((row) => row[i] !== EMPTY)?.[i]
      const css = /text-align\s*:\s*(\w+)/i.exec(cell?.attrs.style ?? '')?.[1]
      const said = (css ?? cell?.attrs.align ?? '').toLowerCase()
      return said === 'right' || said === 'center' ? said : 'left'
    })
    const [head, ...body] = rows.map((row) => row.map((cell) => this.line(cell)))
    this.blocks.push({ kind: 'table', align, head, rows: body })
  }

  /** Word writes a list as paragraphs that say how deep they are and carry their own mark. */
  private wordList(items: HtmlElement[]) {
    interface Open {
      list: Extract<Block, { kind: 'list' }>
      level: number
    }
    const open: Open[] = []
    for (const item of items) {
      const level = wordLevel(item)
      const mark = plainText(findMark(item) ?? '').trim()
      const words = this.line({ ...item, children: withoutMark(item.children) })
      while (open.length && open[open.length - 1].level > level) open.pop()
      const ordered = /^\(?(?:\d+|[a-z]{1,4})[.)]/i.test(mark)
      let top = open.at(-1)
      // a bullet after a number at the same depth starts a list of its own
      if (top?.level === level && top.list.ordered !== ordered) {
        open.pop()
        top = open.at(-1)
      }
      if (!top || top.level < level) {
        const start = ordered ? Number.parseInt(mark.replace('(', ''), 10) || 1 : 0
        const list: Open['list'] = { kind: 'list', ordered, start, tight: true, items: [] }
        if (top) top.list.items.at(-1)!.children.push(list)
        else this.blocks.push(list)
        top = { list, level }
        open.push(top)
      }
      top.list.items.push({ children: words.length ? [{ kind: 'paragraph', spans: words }] : [] })
    }
  }
}

const wordLevel = ({ attrs }: HtmlElement) =>
  Number(/mso-list\s*:[^;]*level(\d)/i.exec(attrs.style ?? '')?.[1] ?? 0)
const isMark = (node: HtmlNode) =>
  typeof node !== 'string' && /mso-list\s*:\s*Ignore/i.test(node.attrs.style ?? '')
const findMark = (node: HtmlElement): HtmlElement | undefined => {
  for (const child of node.children) {
    if (typeof child === 'string') continue
    const found = isMark(child) ? child : findMark(child)
    if (found) return found
  }
}
const withoutMark = (nodes: HtmlNode[]): HtmlNode[] =>
  nodes.flatMap((node): HtmlNode[] => {
    if (typeof node === 'string') return [node]
    return isMark(node) ? [] : [{ ...node, children: withoutMark(node.children) }]
  })

const firstItem = ({ children }: HtmlElement) =>
  children.find((child) => typeof child !== 'string' && child.tag === 'li' && !isHidden(child)) as
    HtmlElement | undefined

/** Without the styles that are off, so that pieces can be told to be alike. */
const clean = (style: Style): Style =>
  Object.fromEntries(
    Object.entries(style).filter(([, value]) => value !== undefined && value !== false),
  )

/** A picture written into the page itself would be thousands of letters long. */
const pictureAddress = (src: string) => (/^\s*data:/i.test(src) ? undefined : webAddress(src))

const exactText = (node: HtmlNode): string =>
  typeof node === 'string'
    ? node
    : node.tag === 'br'
      ? '\n'
      : node.children.map(exactText).join('') + (node.tag === 'div' || node.tag === 'p' ? '\n' : '')

function checkbox(item: HtmlElement): boolean | undefined {
  const first = item.children.find((child) => typeof child !== 'string' || child.trim())
  if (typeof first === 'string' || !first) return undefined
  if (first.tag === 'input' && first.attrs.type === 'checkbox') return 'checked' in first.attrs
  return first.tag === 'p' || first.tag === 'label' ? checkbox(first) : undefined
}

/** Spaces as a page shows them: one between words, and none around line breaks and edges. */
function tidy(spans: Span[]): Span[] {
  const out: Span[] = []
  let space = true
  for (const span of spans) {
    if (span.breaks) {
      const last = out.at(-1)
      if (last && !last.code) last.text = last.text.trimEnd()
      out.push({ text: '', breaks: true })
      space = true
      continue
    }
    if (span.src !== undefined || span.html) {
      out.push(span)
      space = false
      continue
    }
    let text = span.text.replace(/[^\S\u00a0]+/g, ' ')
    if (space) text = text.trimStart()
    if (!text) continue
    space = /\s$/.test(text)
    out.push({ ...span, text })
  }
  while (out.length) {
    const last = out.at(-1)!
    if (last.src !== undefined || last.html) break
    if (!last.breaks) last.text = last.text.trimEnd()
    if (last.text) break
    out.pop()
  }
  while (out[0]?.breaks) out.shift()
  return out
}

export function htmlToBlocks(source: string, options: HtmlBlocksOptions): Block[] {
  const root = readHtml(source)
  const collector = new Collector(options.pictures)
  collector.walk(root.children)
  collector.end()
  return collector.blocks
}
