import { unescapeXml } from '../ooxml'

/** A tree of what an Office part holds; names without their prefix, which only ever repeats itself. */
export interface Node {
  name: string
  attrs: Record<string, string>
  children: Node[]
  text: string
}

const TOKEN =
  /<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<!\[CDATA\[([\s\S]*?)\]\]>|<(\/?)([\w.-]+:)?([\w.-]+)((?:\s+[\w:.-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|([^<]+)/g
const ATTRIBUTE = /([\w.-]+:)?([\w.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g

export function readTree(xml: string): Node {
  const top: Node = { name: '', attrs: {}, children: [], text: '' }
  const open = [top]
  for (const [, cdata, close, , name, raw, alone, text] of xml.matchAll(TOKEN)) {
    const inside = open.at(-1)!
    if (name) {
      if (close) {
        if (open.length > 1) open.pop()
        continue
      }
      const attrs: Record<string, string> = {}
      for (const [, prefix, key, double, single] of raw.matchAll(ATTRIBUTE)) {
        // r:id and id can stand side by side
        attrs[prefix === 'r:' ? `r:${key}` : key] = unescapeXml(double ?? single)
      }
      const node: Node = { name, attrs, children: [], text: '' }
      inside.children.push(node)
      if (!alone) open.push(node)
      if (open.length > 400) throw new Error('This file is nested too deep to be read')
    } else if (cdata !== undefined) inside.text += cdata
    else if (text) inside.text += unescapeXml(text)
  }
  return top.children.find((node) => node.name) ?? top
}

/** One after the other: find(slide, 'cSld', 'bg', 'bgPr'). */
export function find(node: Node | undefined, ...path: string[]): Node | undefined {
  let at = node
  for (const name of path) at = at?.children.find((child) => child.name === name)
  return at
}
export const all = (node: Node | undefined, name: string) =>
  node?.children.filter((child) => child.name === name) ?? []

export const int = (value: string | undefined, usual = 0) => {
  const read = Number(value)
  return value === undefined || !Number.isFinite(read) ? usual : read
}
export const yes = (value: string | undefined) => value === '1' || value === 'true'
