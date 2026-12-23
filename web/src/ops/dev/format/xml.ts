import { placeOf } from '../../data/json/parse'
import { mistake } from '../made'

/** An XML reader strict enough to say what is wrong, and two ways to write it back. */

interface Part {
  kind: 'open' | 'close' | 'alone' | 'text' | 'cdata' | 'comment' | 'instruction' | 'doctype'
  /** as written, except that a tag's own spacing is made even */
  text: string
  name?: string
  /** xml:space="preserve" */
  exact?: boolean
}

const NAME = '[\\p{L}_:][\\p{L}\\p{M}\\p{N}_:.\\-\\u00b7]*'
const TAG_START = new RegExp(`<(${NAME})`, 'uy')
const CLOSE = new RegExp(`</(${NAME})\\s*>`, 'uy')
const ATTRIBUTE = new RegExp(`(\\s*)(${NAME})(\\s*=\\s*)?("[^"]*"|'[^']*')?`, 'uy')
const DECLARATION =
  /^<\?xml\s+version\s*=\s*(["'])1\.\d+\1(?:\s+encoding\s*=\s*(["'])[a-z][\w.-]*\2)?(?:\s+standalone\s*=\s*(["'])(?:yes|no)\3)?\s*\?>$/i
const PREDEFINED = new Set(['amp', 'lt', 'gt', 'quot', 'apos'])

/** Every character may be written as a number, except most of the first 32. */
function isAllowed(name: string): boolean {
  const code = name[1] === 'x' ? parseInt(name.slice(2), 16) : Number(name.slice(1))
  if (code < 32) return code === 9 || code === 10 || code === 13
  return code < 0xd800 || (code > 0xdfff && code < 0xfffe) || (code > 0xffff && code <= 0x10ffff)
}

/**
 * Where a DOCTYPE ends. It can hold declarations in [ ] with > inside them, so
 * quotes, comments and brackets are stepped over one at a time.
 */
function doctypeEnd(text: string, from: number): number {
  let inside = false
  for (let i = from + 9; i < text.length; i++) {
    const c = text[i]
    const skip =
      c === '"' || c === "'"
        ? c
        : text.startsWith('<!--', i)
          ? '-->'
          : text.startsWith('<?', i)
            ? '?>'
            : ''
    if (skip) {
      const end = text.indexOf(skip, i + (skip.length === 1 ? 1 : 2))
      if (end < 0) return -1
      i = end + skip.length - 1
    } else if (c === '[') inside = true
    else if (c === ']') inside = false
    else if (c === '>' && !inside) return i + 1
  }
  return -1
}

export function readXml(text: string): Part[] {
  const parts: Part[] = []
  const open: { name: string; at: number }[] = []
  let at = text.startsWith('\uFEFF') ? 1 : 0
  const first = at
  let roots = 0
  let ownEntities = false

  const fail = (problem: string, where = at): never => {
    const { line, column } = placeOf(text, where)
    throw mistake(problem, line, column)
  }
  const checkControl = (value: string, from: number) => {
    // oxlint-disable-next-line no-control-regex -- the ones XML does not allow at all
    const control = /[\0-\x08\x0b\x0c\x0e-\x1f\uFFFE\uFFFF]/.exec(value)
    if (control)
      fail('There is a control character here, which XML does not allow', from + control.index)
  }
  const checkReferences = (value: string, from: number) => {
    checkControl(value, from)
    for (const found of value.matchAll(/&(?:(#x[\da-f]+|#\d+|[\p{L}_:][^\s;&<]*);)?/giu)) {
      const [, name] = found
      if (!name) fail('& has to be written as &amp;', from + found.index)
      if (name.startsWith('#') && !isAllowed(name)) {
        fail(`&${name}; stands for a character XML does not allow`, from + found.index)
      }
      if (!name.startsWith('#') && !PREDEFINED.has(name) && !ownEntities) {
        fail(`&${name}; is not a name XML knows`, from + found.index)
      }
    }
  }
  const until = (end: string, what: string, lead: number) => {
    const stop = text.indexOf(end, at + lead)
    if (stop < 0) fail(`This ${what} is never closed`)
    return stop + end.length
  }
  const take = (kind: Part['kind'], end: number, name?: string) => {
    if (kind !== 'text') checkControl(text.slice(at, end), at)
    parts.push({ kind, text: text.slice(at, end), name })
    at = end
  }

  while (at < text.length) {
    if (text[at] !== '<') {
      const next = text.indexOf('<', at)
      const end = next < 0 ? text.length : next
      const value = text.slice(at, end)
      if (!open.length && value.trim()) {
        const where = at + value.search(/\S/)
        fail(
          roots
            ? 'There is text after the end of the outermost tag'
            : 'XML starts with a tag, not with text',
          where,
        )
      }
      if (value.includes(']]>')) fail(']]> cannot be used in text', at + value.indexOf(']]>'))
      checkReferences(value, at)
      take('text', end)
    } else if (text.startsWith('<!--', at)) {
      const end = until('-->', 'comment', 4)
      const double = text.slice(at + 4, end - 3).search(/--|-$/)
      if (double >= 0) fail('-- cannot be used inside a comment', at + 4 + double)
      take('comment', end)
    } else if (text.startsWith('<![CDATA[', at)) {
      if (!open.length) fail('CDATA has to be inside a tag')
      take('cdata', until(']]>', 'CDATA block', 9))
    } else if (text.startsWith('<?', at)) {
      if (/^<\?xml\s/i.test(text.slice(at, at + 6)) && at !== first) {
        fail('The <?xml ?> line has to come first, with nothing before it')
      }
      const end = until('?>', 'instruction', 2)
      if (/^<\?xml\s/.test(text.slice(at, at + 6)) && !DECLARATION.test(text.slice(at, end))) {
        fail('This first line is not as XML has it: <?xml version="1.0" encoding="UTF-8"?>')
      }
      take('instruction', end)
    } else if (/^<!doctype/i.test(text.slice(at, at + 9))) {
      if (roots || open.length) fail('DOCTYPE has to come before the first tag')
      const end = doctypeEnd(text, at)
      if (end < 0) fail('This DOCTYPE is never closed')
      ownEntities ||= /<!ENTITY|SYSTEM|PUBLIC/i.test(text.slice(at, end))
      take('doctype', end)
    } else if (text[at + 1] === '/') {
      CLOSE.lastIndex = at
      const found = CLOSE.exec(text)
      if (!found) fail('This closing tag is not finished')
      const [whole, name] = found!
      const last = open.pop()
      if (!last) fail(`</${name}> closes a tag that was never opened`)
      if (last!.name !== name) {
        const { line } = placeOf(text, last!.at)
        fail(`</${name}> is here, but <${last!.name}> from line ${line} is still open`)
      }
      parts.push({ kind: 'close', text: `</${name}>`, name })
      at += whole.length
    } else {
      TAG_START.lastIndex = at
      const found = TAG_START.exec(text)
      if (!found) fail('< has to be written as &lt; unless it starts a tag')
      const start = at
      const name = found![1]
      let written = `<${name}`
      let exact: boolean | undefined
      const seen = new Set<string>()
      at += found![0].length
      for (;;) {
        const end = /\s*(\/?>)/y
        end.lastIndex = at
        const closed = end.exec(text)
        if (closed) {
          const alone = closed[1] === '/>'
          at = end.lastIndex
          if (!open.length && ++roots > 1) {
            fail('There can be only one outermost tag, and this is a second one', start)
          }
          parts.push({
            kind: alone ? 'alone' : 'open',
            text: `${written}${closed[1]}`,
            name,
            exact,
          })
          if (!alone) open.push({ name, at: start })
          break
        }
        ATTRIBUTE.lastIndex = at
        const attribute = ATTRIBUTE.exec(text)
        if (!attribute) {
          if (/^\s*(<|$)/.test(text.slice(at, at + 200))) fail(`<${name}> is never finished`, start)
          fail(`Something in <${name}> is not a setting written as name="value"`)
        }
        const [whole, gap, key, equals, value] = attribute!
        const place = at + gap.length
        if (!gap) fail('There has to be a space here')
        if (!equals) fail(`${key} has no value; XML needs one, as in ${key}="${key}"`, place)
        if (!value) fail(`The value of ${key} has to be in quotes`, place)
        if (seen.has(key)) fail(`${key} is there twice in one tag`, place)
        if (value.includes('<')) fail('< has to be written as &lt; in a value', place)
        checkReferences(value, at + whole.length - value.length)
        seen.add(key)
        if (key === 'xml:space') exact = value.slice(1, -1) === 'preserve'
        written += ` ${key}=${value}`
        at += whole.length
      }
    }
  }
  if (open.length) fail(`<${open.at(-1)!.name}> is never closed`, open.at(-1)!.at)
  if (!roots) throw new Error('There is no XML here')
  return parts
}

/**
 * For each tag that opens, where it closes, and whether text sits directly
 * inside it. Spaces next to such text belong to it, so those tags are written
 * exactly as they came.
 */
function layout(parts: Part[]) {
  const end = new Map<number, number>()
  const mixed = new Set<number>()
  const open: number[] = []
  const root = parts.find(({ kind }) => kind === 'open')?.name
  const drawing = /^(?:\w+:)?svg$/.test(root ?? '')
  parts.forEach((part, i) => {
    if (part.kind === 'open') {
      open.push(i)
      // in a drawing the space between two pieces of text is a space you can see
      if (part.exact || (drawing && /^(?:\w+:)?text$/.test(part.name!))) mixed.add(i)
    } else if (part.kind === 'close') end.set(open.pop()!, i)
    else if ((part.kind === 'text' && part.text.trim()) || part.kind === 'cdata') {
      if (open.length) mixed.add(open.at(-1)!)
    }
  })
  return { end, mixed }
}

export function formatXml(text: string, indent: string): string {
  const parts = readXml(text)
  const { end, mixed } = layout(parts)
  const lines: string[] = []
  let depth = 0
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i]
    if (part.kind === 'text') continue
    if (part.kind === 'close') depth--
    const lead = indent.repeat(depth)
    if (part.kind !== 'open') {
      lines.push(lead + part.text)
      continue
    }
    const stop = end.get(i)!
    if (mixed.has(i) || stop === i + 1) {
      lines.push(
        lead +
          parts
            .slice(i, stop + 1)
            .map((each) => each.text)
            .join(''),
      )
      i = stop
    } else if (parts.slice(i + 1, stop).every((each) => each.kind === 'text')) {
      // nothing but spaces inside, which may be the value
      lines.push(lead + part.text + parts[i + 1].text + parts[stop].text)
      i = stop
    } else {
      lines.push(lead + part.text)
      depth++
    }
  }
  return `${lines.join('\n')}\n`
}

export function minifyXml(text: string): string {
  const parts = readXml(text)
  const { end, mixed } = layout(parts)
  let out = ''
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i]
    const stop = part.kind === 'open' ? end.get(i)! : i
    const spaces = parts.slice(i + 1, stop).every((each) => each.kind === 'text')
    if (part.kind === 'open' && (mixed.has(i) || spaces)) {
      for (const each of parts.slice(i, stop + 1)) out += each.text
      i = stop
    } else if (part.kind !== 'text' && part.kind !== 'comment') out += part.text
  }
  return out
}
