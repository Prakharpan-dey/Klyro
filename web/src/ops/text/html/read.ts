import { unescapeHtml } from '../../dev/encode/entities'

/**
 * HTML into a tree, for reading what it says.
 *
 * A reader of our own and not the browser's, so that it runs off the page and
 * can neither run a script nor fetch a picture. It follows the rules browsers
 * have for tags left open, as far as they matter to the text.
 */

export interface HtmlElement {
  tag: string
  attrs: Record<string, string>
  children: HtmlNode[]
}
export type HtmlNode = string | HtmlElement

const VOID = new Set(
  'area base br col embed hr img input link meta param source track wbr'.split(' '),
)
/** What is in these is not text, and ends only with their own closing tag. */
const RAW = new Set('script style textarea title noscript iframe noembed noframes xmp'.split(' '))
const DROPPED = new Set(
  'script style noscript iframe noembed noframes template head object svg math select datalist'.split(
    ' ',
  ),
)
const CLOSES_P = new Set(
  'address article aside blockquote center details dialog dir div dl fieldset figcaption figure footer form h1 h2 h3 h4 h5 h6 header hgroup hr main menu nav ol p pre search section summary table ul'.split(
    ' ',
  ),
)
/** Opening one of these closes the ones before it, up to the element that holds them. */
const SIBLINGS: Record<string, { ends: Set<string>; within: Set<string> }> = {}
const siblings = (tags: string, ends: string, within: string) => {
  for (const tag of tags.split(' ')) {
    SIBLINGS[tag] = { ends: new Set(ends.split(' ')), within: new Set(within.split(' ')) }
  }
}
siblings('li', 'li', 'ul ol menu dir')
siblings('dt dd', 'dt dd', 'dl')
siblings('td th', 'td th', 'tr table')
siblings('tr', 'tr td th', 'table')
siblings('thead tbody tfoot', 'thead tbody tfoot tr td th caption colgroup', 'table')
siblings('option', 'option', 'select')

const MAX_DEPTH = 400
const NOTHING = new Set<string>()
const TABLE = new Set(['table'])
const CELL = new Set(['td', 'th', 'table'])
const IN_TABLE = new Set('tr td th thead tbody tfoot caption'.split(' '))
/** A paragraph or a link inside one of these is its own, whatever is open around it. */
const HOLDERS = new Set('td th table li button caption'.split(' '))
const HEAD_ONLY = new Set('title meta link style script base noscript template'.split(' '))

const TAG =
  /<!--[\s\S]*?(?:-->|$)|<!\[CDATA\[([\s\S]*?)(?:\]\]>|$)|<[!?][^>]*(?:>|$)|<(\/?)([a-z][^\s/>]*)((?:=\s*(?:"[^"]*(?:"|$)|'[^']*(?:'|$))|[^>])*)(?:>|$)/gi
const ATTRIBUTE = /([^\s"'<>/=]+)(?:\s*=\s*(?:"([^"]*)"?|'([^']*)'?|([^\s"'=<>`]+)))?/g

function readAttributes(text: string): Record<string, string> {
  const attrs: Record<string, string> = {}
  for (const [, name, double, single, bare] of text.matchAll(ATTRIBUTE)) {
    const key = name.toLowerCase()
    if (!Object.hasOwn(attrs, key)) attrs[key] = unescapeHtml(double ?? single ?? bare ?? '').text
  }
  return attrs
}

export function readHtml(source: string): HtmlElement {
  const text = source.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n')
  const root: HtmlElement = { tag: '#root', attrs: {}, children: [] }
  const open: HtmlElement[] = [root]
  const top = () => open[open.length - 1]
  const add = (words: string) => {
    if (!words) return
    if (top().tag === 'head' && words.trim()) open.pop()
    const { children } = top()
    const last = children.length - 1
    if (typeof children[last] === 'string') children[last] += words
    else children.push(words)
  }
  const isOpen = (tag: string, stop: Set<string>) => {
    for (let i = open.length - 1; i > 0; i--) {
      if (open[i].tag === tag) return i
      if (stop.has(open[i].tag)) return 0
    }
    return 0
  }

  let at = 0
  TAG.lastIndex = 0
  for (let found = TAG.exec(text); found; found = TAG.exec(text)) {
    add(unescapeHtml(text.slice(at, found.index)).text)
    at = TAG.lastIndex
    const [, data, slash, name, rest] = found
    if (data !== undefined) add(data)
    if (!name) continue
    const tag = name.toLowerCase()

    if (slash) {
      if (tag === 'br') {
        top().children.push({ tag: 'br', attrs: {}, children: [] })
        continue
      }
      // any heading's end closes the one that is open
      if (/^h[1-6]$/.test(tag)) {
        const at = open.findLastIndex((each) => /^h[1-6]$/.test(each.tag))
        if (at > 0) open.length = at
        continue
      }
      // a closing tag for something not open here is a slip, and browsers skip it
      const from = isOpen(tag, tag === 'table' ? NOTHING : IN_TABLE.has(tag) ? TABLE : CELL)
      if (from) open.length = from
      // with nothing to close, browsers still end the line here
      else if (tag === 'p') top().children.push({ tag: 'p', attrs: {}, children: [] })
      continue
    }

    // a page may leave </head> out, and everything after it is meant to be seen
    if (tag === 'body') open.length = 1
    else if (top().tag === 'head' && !HEAD_ONLY.has(tag)) open.pop()
    if (CLOSES_P.has(tag)) {
      const from = isOpen('p', HOLDERS)
      if (from) open.length = from
    }
    if (/^h[1-6]$/.test(tag) && /^h[1-6]$/.test(top().tag)) open.length--
    const family = SIBLINGS[tag]
    if (family) {
      for (let i = open.length - 1; i > 0 && !family.within.has(open[i].tag); i--) {
        if (family.ends.has(open[i].tag)) open.length = i
      }
    }
    if (tag === 'a') {
      // links do not nest
      const from = isOpen('a', HOLDERS)
      if (from) open.length = from
    }

    const element: HtmlElement = { tag, attrs: readAttributes(rest), children: [] }
    const kept = !DROPPED.has(tag)
    if (kept) top().children.push(element)
    if (VOID.has(tag)) continue
    if (RAW.has(tag)) {
      const close = new RegExp(`</${tag}(?=[\\s/>])[^>]*>|$`, 'gi')
      close.lastIndex = at
      const end = close.exec(text)!
      if (tag === 'textarea') element.children.push(unescapeHtml(text.slice(at, end.index)).text)
      at = TAG.lastIndex = end.index + end[0].length
      if (at >= text.length) break
      continue
    }
    if (/\/$/.test(rest) && !kept) continue
    if (open.length < MAX_DEPTH) open.push(element)
  }
  add(unescapeHtml(text.slice(at)).text)
  return root
}

const BLOCKS = new Set(
  `${[...CLOSES_P].join(' ')} body html li dt dd tr td th thead tbody tfoot caption legend option optgroup #root`.split(
    ' ',
  ),
)
export const isBlock = (node: HtmlNode) => typeof node !== 'string' && BLOCKS.has(node.tag)

/** Not shown on the page either. */
export function isHidden({ attrs, tag }: HtmlElement): boolean {
  return (
    'hidden' in attrs ||
    /(?:^|;)\s*(?:display\s*:\s*none|visibility\s*:\s*hidden|mso-hide\s*:\s*all)/i.test(
      attrs.style ?? '',
    ) ||
    (tag === 'input' && attrs.type === 'hidden')
  )
}

/** The first element of a kind, looked for from the top. */
export function findElement(node: HtmlElement, tag: string): HtmlElement | undefined {
  if (node.tag === tag) return node
  for (const child of node.children) {
    const found = typeof child === 'string' ? undefined : findElement(child, tag)
    if (found) return found
  }
}
