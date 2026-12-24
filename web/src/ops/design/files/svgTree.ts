import { mistake } from '../../dev/made'
import { readXml } from '../../dev/format/xml'

export interface SvgNode {
  /** without a prefix for what SVG knows itself; '' for text */
  name: string
  /** set for anything that is not SVG, such as a drawing program's notes or a piece of a web page */
  foreign?: boolean
  /** the address that says what a foreign one is */
  space?: string
  /** as they are meant, with &quot; and the like already read */
  attrs: Map<string, string>
  children: SvgNode[]
  /** of a piece of text, as it is meant */
  text: string
}

export const isText = (node: SvgNode) => !node.name
const ATTRIBUTE = /([^\s=]+)=("[^"]*"|'[^']*')/g

export const SVG = 'http://www.w3.org/2000/svg'
export const XLINK = 'http://www.w3.org/1999/xlink'

/**
 * Drawing programs shorten long addresses with names of their own, as in
 * <!ENTITY ns_svg "http://www.w3.org/2000/svg">. A name made of other names can
 * grow without end, so only plain ones are put in.
 */
function putEntities(text: string): string {
  const doctype = /<!DOCTYPE[^[>]*\[([\s\S]*?)\]\s*>/i.exec(text)
  if (!doctype) return text
  const own = new Map<string, string>()
  for (const [, name, double, single] of doctype[1].matchAll(
    /<!ENTITY\s+([\w.:-]+)\s+(?:"([^"]*)"|'([^']*)')\s*>/g,
  )) {
    const value = double ?? single
    if (value.includes('&') || value.includes('<') || value.length > 2000) {
      throw new Error(
        'This file builds its content out of names inside names, which is not read here',
      )
    }
    own.set(name, value)
  }
  if (!own.size) return text
  const body = text.replace(doctype[0], () => '')
  // a short name for a long text, used many times, is how a small file fills a memory
  let grown = 0
  return body.replace(/&([\w.:-]+);/g, (whole, name: string) => {
    const value = own.get(name)
    if (value === undefined) return whole
    grown += value.length
    if (grown > 5_000_000) throw new Error('This file grows far too large when it is read')
    return value
  })
}

const NAMED: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }
const unescape = (text: string) =>
  text.replace(
    /&(?:#x([\da-f]+)|#(\d+)|(\w+));/gi,
    (whole, hex: string, decimal: string, name: string) => {
      if (name) return NAMED[name] ?? whole
      return String.fromCodePoint(hex ? parseInt(hex, 16) : Number(decimal))
    },
  )

const MOST_DEPTH = 1000

export function readSvg(source: string): SvgNode {
  const parts = readXml(putEntities(source))
  const top: SvgNode = { name: '#top', attrs: new Map(), children: [], text: '' }
  const open: { node: SvgNode; spaces: Map<string, string> }[] = [
    // files that leave it out mean what everybody means by these
    {
      node: top,
      spaces: new Map([
        ['', SVG],
        ['svg', SVG],
        ['xlink', XLINK],
        ['xml', 'xml'],
      ]),
    },
  ]
  for (const { kind, name, text } of parts) {
    const { node: inside, spaces: outer } = open.at(-1)!
    if (kind === 'close') open.pop()
    else if (kind === 'text' || kind === 'cdata') {
      const words = kind === 'cdata' ? text.slice(9, -3) : unescape(text)
      inside.children.push({ name: '', attrs: new Map(), children: [], text: words })
    } else if (kind === 'open' || kind === 'alone') {
      const spaces = new Map(outer)
      const written = Array.from(text.matchAll(ATTRIBUTE), ([, key, value]) => {
        // a line end inside a value counts as a space
        const meant = unescape(value.slice(1, -1).replace(/[\t\r\n]/g, ' '))
        if (key === 'xmlns') spaces.set('', meant)
        else if (key.startsWith('xmlns:')) spaces.set(key.slice(6), meant)
        return [key, meant] as const
      })
      const split = (full: string): [string, string] => {
        const at = full.indexOf(':')
        return at < 0 ? ['', full] : [full.slice(0, at), full.slice(at + 1)]
      }
      const [prefix, own] = split(name!)
      const foreign = spaces.get(prefix) !== SVG
      const attrs = new Map<string, string>()
      for (const [key, value] of written) {
        if (/^xmlns(?::|$)/.test(key)) continue
        const [lead, bare] = split(key)
        // whatever a file calls them, there is one name for each here
        if (!lead) attrs.set(key, value)
        else if (spaces.get(lead) === XLINK) attrs.set(`xlink:${bare}`, value)
        else if (lead === 'xml') attrs.set(key, value)
        else attrs.set(`?:${bare}`, value)
      }
      const node: SvgNode = {
        name: own,
        attrs,
        children: [],
        text: '',
        ...(foreign && { foreign, space: spaces.get(prefix) ?? '' }),
      }
      inside.children.push(node)
      if (kind === 'open') open.push({ node, spaces })
      if (open.length > MOST_DEPTH) {
        throw mistake('This drawing is nested too deep to be read', 1, 1)
      }
    }
  }
  const root = top.children.find((node) => !isText(node))
  if (root?.name !== 'svg' || root.foreign) throw new Error('This is not an SVG file')
  return root
}

const escapeText = (text: string) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/]]>/g, ']]&gt;')
/** In the quotes that need the least written differently. */
function quoted(value: string): string {
  const safe = value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/[\t\r\n]/g, (sign) => `&#${sign.charCodeAt(0)};`)
  return safe.includes('"') && !safe.includes("'")
    ? `'${safe}'`
    : `"${safe.replace(/"/g, '&quot;')}"`
}

function writeNode(node: SvgNode, outer = SVG): string {
  if (isText(node)) return escapeText(node.text)
  // a page inside a drawing has to say so, or it would be taken for more drawing
  const space = node.foreign ? (node.space ?? '') : SVG
  const says = space === outer ? '' : ` xmlns=${quoted(space)}`
  const attrs = says + Array.from(node.attrs, ([key, value]) => ` ${key}=${quoted(value)}`).join('')
  if (!node.children.length) return `<${node.name}${attrs}/>`
  return `<${node.name}${attrs}>${node.children.map((child) => writeNode(child, space)).join('')}</${node.name}>`
}

export function writeSvg(root: SvgNode): string {
  const linked = [...walk(root)].some(({ attrs }) =>
    [...attrs.keys()].some((key) => key.startsWith('xlink:')),
  )
  const attrs = new Map([
    ['xmlns', SVG],
    ...(linked ? [['xmlns:xlink', XLINK] as const] : []),
    ...root.attrs,
  ])
  return writeNode({ ...root, attrs })
}

export function* walk(node: SvgNode): Generator<SvgNode> {
  yield node
  for (const child of node.children) yield* walk(child)
}
