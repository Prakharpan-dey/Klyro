import { gridOf, isLayout } from './grid'
import { isBlock, isHidden, readHtml, type HtmlElement, type HtmlNode } from './read'

export interface HtmlTextOptions {
  /** where links lead, after their words */
  links: boolean
  /** bullets and numbers in front of list items */
  lists: boolean
  /** what a picture shows, as [words] */
  pictures: boolean
}

/** Text as it is put together: words on a line, and how many lines to leave before the next. */
class Writer {
  private out = ''
  private line = ''
  private gap = 0
  private space = false
  private lead = ''
  private hang = ''
  /** above 0, everything goes on one line */
  flat = 0

  /** indents everything until it is called again; the first line can differ */
  indent(hang: string, lead = hang) {
    const before = this.hang
    this.hang = hang
    this.lead = lead
    return before
  }
  words(text: string) {
    for (const part of text.split(/([^\S\u00a0]+)/)) {
      if (!part) continue
      if (/^[^\S\u00a0]/.test(part)) this.space = true
      else {
        if (this.space && this.line && !this.line.endsWith('\t')) this.line += ' '
        this.line += part
        this.space = false
      }
    }
  }
  exact(text: string) {
    this.space = false
    text.split('\n').forEach((line, i) => {
      if (i) this.end(1, true)
      this.line += line
    })
  }
  end(gap = 1, even = false) {
    if (this.flat) {
      this.space = true
      return
    }
    if (this.line || even) {
      const start = this.out ? '\n'.repeat(Math.max(1, this.gap)) : ''
      this.out += start + (this.line ? this.lead + this.line.trimEnd() : '')
      this.lead = this.hang
      this.line = ''
      this.gap = 0
    }
    this.gap = Math.max(this.gap, gap)
    this.space = false
  }
  finish() {
    this.end()
    return this.out
  }
}

const SIGNS = '0123456789+-=()n'
const RAISED = '⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻⁼⁽⁾ⁿ'
const LOWERED = '₀₁₂₃₄₅₆₇₈₉₊₋₌₍₎ₙ'
const raise = (text: string, to: string) =>
  text && [...text].every((sign) => SIGNS.includes(sign))
    ? [...text].map((sign) => to[SIGNS.indexOf(sign)]).join('')
    : undefined

const GAPS = new Set('p h1 h2 h3 h4 h5 h6 ul ol dl table blockquote pre figure'.split(' '))

export function htmlToText(source: string, options: HtmlTextOptions): string {
  const writer = new Writer()

  const walk = (nodes: HtmlNode[], depth: number, exact: boolean) => {
    for (const node of nodes) {
      if (typeof node === 'string') {
        if (exact) writer.exact(node)
        else writer.words(node)
      } else if (!isHidden(node)) element(node, depth, exact)
    }
  }

  const element = (node: HtmlElement, depth: number, exact: boolean) => {
    const { tag, attrs, children } = node
    const inside = () => walk(children, depth, exact || tag === 'pre' || tag === 'textarea')
    if (tag === 'br') return writer.end(1, true)
    if (tag === 'hr') {
      writer.end(2)
      writer.words('-----')
      return writer.end(2)
    }
    if (tag === 'img') {
      if (options.pictures && attrs.alt?.trim()) writer.words(` [${attrs.alt.trim()}] `)
      return
    }
    if (tag === 'a') {
      inside()
      const href = attrs.href?.trim() ?? ''
      const said = plainText(node).trim()
      if (options.links && /^(?:https?:|mailto:|tel:)/i.test(href)) {
        const bare = href.replace(/^(?:mailto|tel):/i, '')
        // a link that is its own address needs it only once
        const same = (text: string) => text.replace(/^https?:\/\/|\/$/gi, '').toLowerCase()
        if (same(bare) !== same(said)) writer.words(` (${bare})`)
      }
      return
    }
    if (tag === 'li' || tag === 'dd') {
      writer.end()
      const list = tag === 'li' && options.lists
      const pad = '  '.repeat(tag === 'dd' ? 1 : Math.max(0, depth - 1))
      const mark = list ? `${attrs['#mark'] ?? '-'} ` : ''
      const before = writer.indent(pad + ' '.repeat(mark.length), pad + mark)
      inside()
      writer.end()
      writer.indent(before)
      return
    }
    if (tag === 'ul' || tag === 'ol' || tag === 'menu') {
      // a list inside a list does not need a gap around it
      const gap = depth ? 1 : 2
      writer.end(gap)
      const items = children.filter((child) => typeof child !== 'string' && child.tag === 'li')
      const down = 'reversed' in attrs
      let n = Number.parseInt(attrs.start ?? '', 10) || (down ? items.length : 1)
      for (const child of children) {
        if (typeof child === 'string' || child.tag !== 'li' || isHidden(child)) continue
        if (tag !== 'ol') continue
        n = Number.parseInt(child.attrs.value ?? '', 10) || n
        child.attrs['#mark'] = `${n}.`
        n += down ? -1 : 1
      }
      walk(children, depth + 1, exact)
      return writer.end(gap)
    }
    if (tag === 'table') {
      const { rows, above } = gridOf(node)
      writer.end(2)
      walk(above, depth, exact)
      writer.end()
      if (isLayout(node, rows)) {
        for (const cell of new Set(rows.flat())) {
          walk(cell.children, depth, exact)
          writer.end()
        }
      } else {
        for (const row of rows) {
          // a cell is one piece of a line, whatever paragraphs it holds
          writer.flat++
          row.forEach((cell, i) => {
            if (i) writer.exact('\t')
            walk(cell.children, depth, false)
          })
          writer.flat--
          writer.end()
        }
      }
      return writer.end(2)
    }
    if (tag === 'sup' || tag === 'sub') {
      // 10 to the 6 must not become 106; there are small digits for that
      const small = raise(plainText(node).trim(), tag === 'sup' ? RAISED : LOWERED)
      if (small) return writer.words(small)
    }
    if (isBlock(node) && tag !== 'td' && tag !== 'th') {
      const gap = GAPS.has(tag) ? 2 : 1
      writer.end(gap)
      inside()
      return writer.end(gap)
    }
    if (tag === 'input' && /^checkbox$/i.test(attrs.type ?? '')) {
      return writer.words('checked' in attrs ? '[x] ' : '[ ] ')
    }
    inside()
  }

  walk(readHtml(source).children, 0, false)
  const made = writer.finish().replaceAll('\u00a0', ' ')
  return made ? `${made}\n` : ''
}

/** The words of a node and nothing else. */
export function plainText(node: HtmlNode): string {
  if (typeof node === 'string') return node.replace(/\s+/g, ' ')
  if (isHidden(node)) return ''
  if (node.tag === 'br') return ' '
  const inside = node.children.map(plainText).join('')
  return isBlock(node) ? ` ${inside} ` : inside
}
