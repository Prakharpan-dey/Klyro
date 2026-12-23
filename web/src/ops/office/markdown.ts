/**
 * Markdown to a plain tree of blocks.
 *
 * Blocks nest (a list in a quote in a list); the text inside them does not:
 * it comes out as a flat run of spans, each carrying its own styling, which is
 * all a page needs and leaves nothing to recurse into.
 *
 * The text may be anything somebody was sent, so every step is a single pass
 * or has a fixed ceiling. No input can make this slow or overflow the stack.
 */

export interface Span {
  text: string
  bold?: boolean
  italic?: boolean
  strike?: boolean
  code?: boolean
  /** an http, https or mailto address */
  href?: string
  /** stands in for a picture: this is its alt text */
  picture?: boolean
  /** where the picture is; only with `rich` */
  src?: string
  /** of a link or a picture; only with `rich` */
  title?: string
  /** tells two links side by side apart; only with `rich` */
  link?: number
  /** HTML written in the text, as it was; only with `rich` */
  html?: boolean
  /** a line break the author asked for; `text` is empty */
  breaks?: boolean
}

export type Align = 'left' | 'center' | 'right'

export interface ListItem {
  /** undefined when the item is not a task */
  checked?: boolean
  children: Block[]
}

export type Block =
  | {
      kind: 'heading'
      level: 1 | 2 | 3 | 4 | 5 | 6
      spans: Span[]
      /** its line, counted from 0, when nothing is around it; only with `rich` */
      line?: number
    }
  | { kind: 'paragraph'; spans: Span[] }
  | {
      kind: 'code'
      text: string
      /** the language named after the fence; only with `rich` */
      language?: string
    }
  /** only with `rich` */
  | { kind: 'html'; text: string; line?: number }
  | { kind: 'quote'; children: Block[] }
  | { kind: 'list'; ordered: boolean; start: number; tight: boolean; items: ListItem[] }
  | { kind: 'rule' }
  | { kind: 'table'; align: Align[]; head: Span[][]; rows: Span[][][] }

/**
 * A page needs only the words and how they look. Turning Markdown into HTML
 * needs the rest too: titles, pictures, languages, relative links and HTML.
 */
export interface Rich {
  /** the address to use, or nothing to leave only the words of the link */
  address: (raw: string, picture?: boolean) => string | undefined
  /** what &name; stands for */
  entity: (name: string) => string | undefined
}

/** Quotes and lists deeper than this are read as plain text. */
const MAX_DEPTH = 10
const MAX_ADDRESS = 2048
const MAX_TITLE = 500
/** A picture written into the text itself, which is longer than any address. */
const DATA_PICTURE = /data:image\/[\w.+-]{1,40}[;,][^\s()<>"]*/y
/** Brackets inside an address, the same ceiling other readers use. */
const MAX_BRACKETS = 32

/** The address if it is one a PDF should link to; anything else is only text. */
export function safeHref(raw: string): string | undefined {
  if (!/^(https?:\/\/|mailto:)/i.test(raw)) return undefined
  try {
    const url = new URL(raw)
    return /^(https?|mailto):$/.test(url.protocol) ? url.href : undefined
  } catch {
    return undefined
  }
}

// ---------------------------------------------------------------- inline

const ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: '\u00a0',
  copy: '©',
  reg: '®',
  trade: '™',
  hellip: '…',
  mdash: '—',
  ndash: '–',
  lsquo: '‘',
  rsquo: '’',
  ldquo: '“',
  rdquo: '”',
  bull: '•',
  middot: '·',
  deg: '°',
  times: '×',
  euro: '€',
  pound: '£',
  laquo: '«',
  raquo: '»',
}

function decodeEntity(body: string, rich?: Rich): string | undefined {
  const number = /^#(?:x([0-9a-f]{1,6})|(\d{1,7}))$/i.exec(body)
  if (!number) {
    if (rich) return body[0] === '#' ? undefined : rich.entity(body)
    return Object.hasOwn(ENTITIES, body) ? ENTITIES[body] : undefined
  }
  const code = number[1] ? parseInt(number[1], 16) : Number(number[2])
  const valid = code > 0 && code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff)
  return valid ? String.fromCodePoint(code) : undefined
}

const decodeAll = (text: string, rich: Rich) =>
  text.replace(/&(#?\w{1,32});/g, (whole, body: string) => decodeEntity(body, rich) ?? whole)

const ESCAPABLE = /[!-/:-@[-`{-~]/
const SPACE = /\s/
const PUNCTUATION = /[\p{P}\p{S}]/u

type Target = { href: string; title?: string }
type Definitions = Map<string, Target>
const labelKey = (label: string) => label.trim().replace(/\s+/g, ' ').toLowerCase()

/** Reads `(address "title")`; `open` is the bracket. */
function readDestination(text: string, open: number): (Target & { end: number }) | null {
  let i = open + 1
  const skip = () => {
    const limit = Math.min(text.length, i + MAX_TITLE)
    while (i < limit && SPACE.test(text[i])) i++
  }
  skip()
  let href = ''
  DATA_PICTURE.lastIndex = i
  const data = text.startsWith('data:image/', i) && DATA_PICTURE.exec(text)?.[0]
  const limit = Math.min(text.length, i + MAX_ADDRESS)
  if (data) {
    href = data
    i += data.length
  } else if (text[i] === '<') {
    i++
    while (i < limit && !'<>\n'.includes(text[i])) href += text[i++]
    if (text[i] !== '>') return null
    i++
  } else {
    let depth = 0
    for (; i < limit && !SPACE.test(text[i]); i++) {
      if (text[i] === '\\' && ESCAPABLE.test(text[i + 1] ?? '')) i++
      else if (text[i] === '(' && ++depth > MAX_BRACKETS) return null
      else if (text[i] === ')' && depth-- === 0) break
      href += text[i]
    }
  }
  skip()
  let title: string | undefined
  const quote = text[i]
  if (SPACE.test(text[i - 1]) && (quote === '"' || quote === "'" || quote === '(')) {
    const close = quote === '(' ? ')' : quote
    const stop = Math.min(text.length, i + MAX_TITLE)
    i++
    const from = i
    while (i < stop && text[i] !== close) i += text[i] === '\\' ? 2 : 1
    if (text[i] !== close) return null
    title = unescape(text.slice(from, i))
    i++
    skip()
  }
  return text[i] === ')' ? { href, title, end: i + 1 } : null
}

const unescape = (text: string) => text.replace(/\\([!-/:-@[-`{-~])/g, '$1')

/** A tag, a comment or the like, by the rules for HTML inside a line. */
const INLINE_HTML =
  /^(?:<[a-z][a-z\d-]*(?:\s+[a-z_:][\w.:-]*(?:\s*=\s*(?:[^\s"'=<>`]+|'[^']*'|"[^"]*"))?)*\s*\/?>|<\/[a-z][a-z\d-]*\s*>|<!---?>|<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<![a-z][^>]*>|<!\[CDATA\[[\s\S]*?\]\]>)/i
/** Longest tag looked for, so that a row of < cannot take for ever. */
const MAX_TAG = 4096

interface Token {
  text: string
  code?: boolean
  breaks?: boolean
  href?: string
  title?: string
  link?: number
  src?: string
  html?: boolean
}

interface Delimiter {
  /** index of its token */
  token: number
  char: string
  /** marks not used up yet */
  count: number
  /** marks it had in the source */
  size: number
  opens: boolean
  closes: boolean
}

/** Something that starts at one token and ends before another. */
interface Range {
  from: number
  to: number
}

type Styled = Record<'bold' | 'italic' | 'strike' | 'picture', Range[]>

interface Opener {
  token: number
  picture: boolean
  /** how many delimiters came before it */
  delimiters: number
  /** where its label starts in the source */
  label: number
}

export function parseInline(
  source: string,
  definitions: Definitions = new Map(),
  rich?: Rich,
): Span[] {
  const address = rich?.address ?? safeHref
  let links = 0
  const text = source.trim()
  const tokens: Token[] = []
  const delimiters: Delimiter[] = []
  let openers: Opener[] = []
  const styled: Styled = { bold: [], italic: [], strike: [], picture: [] }
  /** run lengths of backticks known not to appear again after a position */
  const missing = new Map<number, true>()

  let plain = ''
  const flush = () => {
    if (plain) tokens.push({ text: plain })
    plain = ''
  }

  let i = 0
  while (i < text.length) {
    const char = text[i]

    if (char === '\\') {
      const next = text[i + 1]
      if (next === '\n') {
        flush()
        tokens.push({ text: '', breaks: true })
        i += 2
      } else if (next && ESCAPABLE.test(next)) {
        plain += next
        i += 2
      } else {
        plain += char
        i++
      }
      continue
    }

    if (char === '\n') {
      if (plain.endsWith('  ')) {
        plain = plain.trimEnd()
        flush()
        tokens.push({ text: '', breaks: true })
      } else {
        if (rich) plain = plain.trimEnd()
        plain += rich ? '\n' : ' '
      }
      i++
      while (text[i] === ' ') i++
      continue
    }

    if (char === '`') {
      let end = i
      while (text[end] === '`') end++
      const length = end - i
      const close = missing.has(length) ? -1 : findBackticks(text, end, length)
      if (close < 0) {
        missing.set(length, true)
        plain += text.slice(i, end)
        i = end
        continue
      }
      flush()
      let code = text.slice(end, close).replace(/\n/g, ' ')
      if (code.startsWith(' ') && code.endsWith(' ') && code.trim()) code = code.slice(1, -1)
      tokens.push({ text: code, code: true })
      i = close + length
      continue
    }

    if (char === '*' || char === '_' || char === '~') {
      let end = i
      while (text[end] === char) end++
      const count = end - i
      if (char === '~' && count !== 2) {
        plain += text.slice(i, end)
        i = end
        continue
      }
      const before = i ? text[i - 1] : ' '
      const after = text[end] ?? ' '
      const left =
        !SPACE.test(after) &&
        (!PUNCTUATION.test(after) || SPACE.test(before) || PUNCTUATION.test(before))
      const right =
        !SPACE.test(before) &&
        (!PUNCTUATION.test(before) || SPACE.test(after) || PUNCTUATION.test(after))
      flush()
      delimiters.push({
        token: tokens.length,
        char,
        count,
        size: count,
        // snake_case is a name, not emphasis
        opens: left && (char !== '_' || !right || PUNCTUATION.test(before)),
        closes: right && (char !== '_' || !left || PUNCTUATION.test(after)),
      })
      tokens.push({ text: text.slice(i, end) })
      i = end
      continue
    }

    if (char === '[' || (char === '!' && text[i + 1] === '[')) {
      flush()
      const mark = char === '!' ? '![' : '['
      i += mark.length
      openers.push({
        token: tokens.length,
        picture: char === '!',
        delimiters: delimiters.length,
        label: i,
      })
      tokens.push({ text: mark })
      continue
    }

    if (char === ']') {
      const opener = openers.pop()
      const found = opener && findTarget(text, opener.label, i, definitions)
      if (!opener || !found) {
        plain += char
        i++
        continue
      }
      flush()
      // emphasis inside a link pairs up inside it
      pairDelimiters(delimiters.splice(opener.delimiters), tokens, styled)
      tokens[opener.token].text = ''
      const href = rich
        ? rich.address(decodeAll(found.href, rich), opener.picture)
        : safeHref(found.href)
      const title = rich && found.title ? decodeAll(found.title, rich) : undefined
      if (opener.picture) {
        if (rich) {
          // alt text has no styles, so the picture is one piece
          const alt = tokens
            .slice(opener.token + 1)
            .map((token) => (token.breaks ? '\n' : token.html ? '' : token.text))
            .join('')
          tokens.length = opener.token + 1
          for (const ranges of Object.values(styled) as Range[][]) {
            for (let r = ranges.length - 1; r >= 0; r--) {
              if (ranges[r].from > opener.token) ranges.splice(r, 1)
            }
          }
          tokens.push({ text: alt, src: href ?? '', title, link: ++links })
        } else if (tokens.length === opener.token + 1) tokens.push({ text: '[picture]' })
        styled.picture.push({ from: opener.token + 1, to: tokens.length })
      } else {
        if (rich) {
          links++
          // an empty link is still a place to go to, unlike an empty word
          for (let t = opener.token + 1; t < tokens.length; t++) {
            Object.assign(tokens[t], { href, link: links })
            if (!tokens[t].src) tokens[t].title = title
          }
        } else for (let t = opener.token + 1; t < tokens.length; t++) tokens[t].href = href
        // links do not nest
        openers = openers.filter(({ picture }) => picture)
      }
      i = found.end
      continue
    }

    if (char === '<') {
      const close = text.slice(i + 1, i + MAX_ADDRESS).search(/[\s<>]/)
      const inner = close > 0 && text[i + 1 + close] === '>' ? text.slice(i + 1, i + 1 + close) : ''
      const mail = /^[\w.+-]+@[\w-]+(\.[\w-]+)+$/.test(inner)
      const scheme = !rich || /^[a-z][a-z\d+.-]{1,31}:/i.test(inner)
      const href = mail ? `mailto:${inner}` : scheme ? address(inner) : undefined
      if (href) {
        flush()
        tokens.push({ text: inner, href })
        i += inner.length + 2
        continue
      }
      const tag = rich && INLINE_HTML.exec(text.slice(i, i + MAX_TAG))?.[0]
      if (tag) {
        flush()
        tokens.push({ text: tag, html: true })
        i += tag.length
        continue
      }
    }

    if (char === '&') {
      const semicolon = text.slice(i + 1, i + (rich ? 34 : 12)).indexOf(';')
      const decoded = semicolon > 0 && decodeEntity(text.slice(i + 1, i + 1 + semicolon), rich)
      if (decoded) {
        plain += decoded
        i += semicolon + 2
        continue
      }
    }

    if (
      char === 'h' &&
      /^https?:\/\//.test(text.slice(i, i + 8)) &&
      !/\w/.test(text[i - 1] ?? '')
    ) {
      const bare = bareAddress(text, i)
      const href = address(bare)
      if (href) {
        flush()
        tokens.push({ text: bare, href })
        i += bare.length
        continue
      }
    }

    plain += char
    i++
  }
  flush()
  pairDelimiters(delimiters, tokens, styled)
  return toSpans(tokens, styled)
}

function findBackticks(text: string, from: number, length: number): number {
  let i = text.indexOf('`', from)
  while (i >= 0) {
    let end = i
    while (text[end] === '`') end++
    if (end - i === length) return i
    i = text.indexOf('`', end)
  }
  return -1
}

/** Where the brackets that end at `close` lead: `(address)`, `[label]` or their own text. */
function findTarget(text: string, label: number, close: number, definitions: Definitions) {
  if (text[close + 1] === '(') {
    const inline = readDestination(text, close + 1)
    if (inline) return inline
  }
  if (!definitions.size || close - label > 200) return null
  const own = labelKey(text.slice(label, close))
  if (text[close + 1] === '[') {
    const end = text.slice(close + 2, close + 202).indexOf(']')
    if (end >= 0) {
      const found = definitions.get(labelKey(text.slice(close + 2, close + 2 + end)) || own)
      if (found) return { ...found, end: close + 3 + end }
      // [words][label] with a label nobody explained is not a link at all
      if (end > 0) return null
    }
  }
  const found = definitions.get(own)
  return found ? { ...found, end: close + 1 } : null
}

/** An address written out in the text, without the punctuation that follows it. */
function bareAddress(text: string, from: number): string {
  let end = from
  let open = 0
  const limit = Math.min(text.length, from + MAX_ADDRESS)
  while (end < limit && !/[\s<>[\]"`]/.test(text[end])) {
    if (text[end] === '(') open++
    if (text[end] === ')') open--
    end++
  }
  while (end > from) {
    const last = text[end - 1]
    if (last === ')' && open < 0) open++
    else if (!/[?!.,:;*_~']/.test(last)) break
    end--
  }
  return text.slice(from, end)
}

/**
 * Matches the marks around emphasis, by the usual CommonMark rules.
 *
 * `floor` remembers, per kind of closing mark, how far back a search has
 * already failed. Without it a long row of asterisks is searched again from
 * every one of them.
 */
function pairDelimiters(list: Delimiter[], tokens: Token[], styled: Styled) {
  // a stack of the openers still waiting: everything matched past is discarded
  const stack: Delimiter[] = []
  const floor = new Map<string, number>()

  for (const closer of list) {
    if (closer.closes) {
      const key = `${closer.char}${closer.opens}${closer.size % 3}`
      let at = stack.length - 1
      while (closer.count && at >= (floor.get(key) ?? 0)) {
        const opener = stack[at]
        const fits =
          opener.char === closer.char &&
          !(
            (closer.opens || opener.closes) &&
            (opener.size + closer.size) % 3 === 0 &&
            closer.size % 3
          )
        if (!fits) {
          at--
          continue
        }
        const used = opener.count >= 2 && closer.count >= 2 ? 2 : 1
        const style = closer.char === '~' ? 'strike' : used === 2 ? 'bold' : 'italic'
        styled[style].push({ from: opener.token + 1, to: closer.token })
        opener.count -= used
        closer.count -= used
        tokens[opener.token].text = opener.char.repeat(opener.count)
        tokens[closer.token].text = closer.char.repeat(closer.count)
        // whatever sat between the two can no longer pair with anything outside
        stack.length = opener.count ? at + 1 : at
        at = stack.length - 1
      }
      if (closer.count) floor.set(key, stack.length)
      for (const [name, value] of floor) if (value > stack.length) floor.set(name, stack.length)
    }
    if (closer.opens && closer.count) stack.push(closer)
  }
}

function toSpans(tokens: Token[], styled: Styled): Span[] {
  const depth = (ranges: Range[]) => {
    const change = new Int32Array(tokens.length + 1)
    for (const { from, to } of ranges) {
      change[from]++
      change[to]--
    }
    for (let i = 1; i < change.length; i++) change[i] += change[i - 1]
    return change
  }
  const bold = depth(styled.bold)
  const italic = depth(styled.italic)
  const strike = depth(styled.strike)
  const picture = depth(styled.picture)

  const spans: Span[] = []
  tokens.forEach((token, i) => {
    if (!token.text && !token.breaks && token.src === undefined) return
    const span: Span = { text: token.text }
    if (token.breaks) span.breaks = true
    if (bold[i]) span.bold = true
    if (italic[i]) span.italic = true
    if (strike[i]) span.strike = true
    if (token.code) span.code = true
    if (token.href !== undefined) span.href = token.href
    if (picture[i] || token.src !== undefined) span.picture = true
    if (token.src !== undefined) span.src = token.src
    if (token.title !== undefined) span.title = token.title
    if (token.link !== undefined) span.link = token.link
    if (token.html) span.html = true
    const last = spans.at(-1)
    if (last && !span.breaks && !last.breaks && sameStyle(last, span)) last.text += span.text
    else spans.push(span)
  })
  return spans
}

const sameStyle = (a: Span, b: Span) =>
  a.bold === b.bold &&
  a.italic === b.italic &&
  a.strike === b.strike &&
  a.code === b.code &&
  a.href === b.href &&
  a.picture === b.picture &&
  a.link === b.link &&
  a.html === b.html

export const spansText = (spans: Span[]) => spans.map((s) => (s.breaks ? ' ' : s.text)).join('')

// ---------------------------------------------------------------- blocks

const indentOf = (line: string) => {
  let i = 0
  while (line[i] === ' ') i++
  return i
}

/** Tabs at the start of a line stand for steps of four columns. */
function expandTabs(line: string): string {
  if (!line.includes('\t')) return line
  let out = ''
  let i = 0
  for (; line[i] === ' ' || line[i] === '\t'; i++) {
    out += line[i] === ' ' ? ' ' : ' '.repeat(4 - (out.length % 4))
  }
  return out + line.slice(i)
}

/** Stands for a tab inside a code block, where it has to stay one. */
const TAB = '\ue009'
const withTabs = (text: string) => text.replaceAll(TAB, '\t')

/** Hides the tabs in fenced code, after the indent the whole block has. */
function keepTabs(lines: string[]): string[] {
  let fence: { lead: string; mark: string } | undefined
  return lines.map((line) => {
    const [, lead, mark] =
      /^([ \t>]*(?:(?:[-+*]|\d{1,9}[.)])[ \t]+)?)(`{3,}|~{3,})/.exec(line) ?? []
    if (!fence) {
      // what stands in place of a list mark on the lines below it is only spaces
      if (mark) fence = { lead: lead.replace(/[^ \t>]/g, ' '), mark }
      return line
    }
    if (
      mark &&
      mark[0] === fence.mark[0] &&
      mark.length >= fence.mark.length &&
      line.trim().endsWith(mark)
    ) {
      fence = undefined
      return line
    }
    if (!line.includes('\t') || !line.startsWith(fence.lead)) return line
    return fence.lead + line.slice(fence.lead.length).replaceAll('\t', TAB)
  })
}

const isBlank = (line: string) => line.trim() === ''

function isRule(line: string): boolean {
  if (indentOf(line) > 3) return false
  const marks = line.replace(/[ \t]/g, '')
  if (marks.length < 3 || !'*-_'.includes(marks[0])) return false
  for (const char of marks) if (char !== marks[0]) return false
  return true
}

interface Fence {
  char: string
  length: number
  indent: number
  /** what stands after the marks, usually a language */
  info: string
}

function openFence(line: string): Fence | null {
  const match = /^( {0,3})(`{3,}|~{3,})(.*)$/.exec(line)
  if (!match || (match[2][0] === '`' && match[3].includes('`'))) return null
  return {
    char: match[2][0],
    length: match[2].length,
    indent: match[1].length,
    info: match[3].trim(),
  }
}

function closesFence(line: string, fence: Fence): boolean {
  const mark = line.trim()
  if (indentOf(line) > 3 || mark.length < fence.length) return false
  for (const char of mark) if (char !== fence.char) return false
  return true
}

function readHeading(line: string) {
  const match = /^ {0,3}(#{1,6})(?:[ \t]+(.*))?$/.exec(line)
  if (!match) return null
  let text = (match[2] ?? '').trim()
  // a closing row of # is decoration
  let end = text.length
  while (end && text[end - 1] === '#') end--
  if (!end || /\s/.test(text[end - 1])) text = text.slice(0, end).trim()
  return { level: match[1].length as 1 | 2 | 3 | 4 | 5 | 6, text }
}

interface Marker {
  ordered: boolean
  /** the bullet itself, or the . or ) after a number: a change starts a new list */
  kind: string
  number: number
  indent: number
  /** columns before the item's own text */
  width: number
  rest: string
}

function readMarker(line: string): Marker | null {
  const match = /^( *)([-+*]|\d{1,9}[.)])([ \t]+|$)/.exec(line)
  if (!match || isRule(line)) return null
  const [whole, lead, mark, gap] = match
  const ordered = mark.length > 1
  // more than four spaces is a code block inside the item, not a wide margin
  const space = gap.length > 4 || whole.length === line.length ? 1 : gap.length
  return {
    ordered,
    kind: mark[mark.length - 1],
    number: ordered ? Number(mark.slice(0, -1)) : 0,
    indent: lead.length,
    width: lead.length + mark.length + space,
    rest:
      gap.length > 4
        ? ' '.repeat(gap.length - 1) + line.slice(whole.length)
        : line.slice(whole.length),
  }
}

/** Table cells of a line; a pipe after a backslash belongs to the text. */
function splitRow(line: string): string[] {
  const text = line.trim()
  const cells: string[] = []
  let cell = ''
  for (let i = text[0] === '|' ? 1 : 0; i < text.length; i++) {
    if (text[i] === '\\' && text[i + 1] === '|') {
      cell += '|'
      i++
    } else if (text[i] === '\\' && i + 1 < text.length) {
      cell += text[i] + text[++i]
    } else if (text[i] === '|') {
      cells.push(cell.trim())
      cell = ''
    } else {
      cell += text[i]
    }
  }
  if (cell.trim()) cells.push(cell.trim())
  return cells
}

function readAlignment(line: string | undefined): Align[] | null {
  if (!line || !line.includes('-') || !/^[ |:-]+$/.test(line)) return null
  const cells = splitRow(line)
  if (!cells.length || !cells.every((cell) => /^:?-+:?$/.test(cell))) return null
  return cells.map((cell) =>
    cell.endsWith(':') ? (cell.startsWith(':') ? 'center' : 'right') : 'left',
  )
}

function readTableHead(line: string, next: string | undefined) {
  if (!line.includes('|')) return null
  const align = readAlignment(next)
  if (!align) return null
  const head = splitRow(line)
  return head.length === align.length ? { head, align } : null
}

/** True when a line begins something that ends the paragraph above it. */
function interrupts(line: string): boolean {
  if (indentOf(line) > 3) return false
  if (/^ {0,3}>/.test(line) || readHeading(line) || openFence(line) || isRule(line)) return true
  const marker = readMarker(line)
  // "1986. A great year" wrapped onto a new line is not a list
  return Boolean(marker && marker.rest && (!marker.ordered || marker.number === 1))
}

/** What opens a stretch of HTML, and what ends it; without an end, an empty line does. */
const HTML_BLOCKS: [RegExp, RegExp | undefined][] = [
  [/^ {0,3}<(?:script|pre|style|textarea)(?=[\s>]|$)/i, /<\/(?:script|pre|style|textarea)>/i],
  [/^ {0,3}<!--/, /-->/],
  [/^ {0,3}<\?/, /\?>/],
  [/^ {0,3}<![a-z]/i, />/],
  [/^ {0,3}<!\[CDATA\[/, /\]\]>/],
  [
    /^ {0,3}<\/?(?:address|article|aside|base|basefont|blockquote|body|caption|center|col|colgroup|dd|details|dialog|dir|div|dl|dt|fieldset|figcaption|figure|footer|form|frame|frameset|h[1-6]|head|header|hr|html|iframe|legend|li|link|main|menu|menuitem|nav|noframes|ol|optgroup|option|p|param|search|section|summary|table|tbody|td|tfoot|th|thead|title|tr|track|ul)(?=\s|\/?>|$)/i,
    undefined,
  ],
]

/** A line that is one whole tag of any other kind opens HTML too, but not inside a paragraph. */
function isLoneTag(line: string): boolean {
  if (indentOf(line) > 3 || line.trim()[0] !== '<' || line.length > MAX_TAG) return false
  const text = line.trim()
  return !/^<[!?]/.test(text) && INLINE_HTML.exec(text)?.[0] === text
}

class Reader {
  readonly definitions: Definitions = new Map()
  /** text is read last, once every link definition is known */
  private readonly later: (() => void)[] = []
  private readonly rich?: Rich

  constructor(rich?: Rich) {
    this.rich = rich
  }

  /** the blocks read last had an empty line somewhere between them */
  private spread = false

  finish() {
    for (const step of this.later) step()
  }

  private inline(given: string): Span[] {
    const text = withTabs(given)
    const spans: Span[] = []
    this.later.push(() => {
      for (const span of parseInline(text, this.definitions, this.rich)) spans.push(span)
    })
    return spans
  }

  blocks(lines: string[], depth: number): Block[] {
    const out: Block[] = []
    let spread = false
    let gap = false
    let i = 0
    while (i < lines.length) {
      const line = lines[i]
      if (isBlank(line)) {
        gap = out.length > 0
        i++
        continue
      }
      if (gap) spread = true

      if (indentOf(line) >= 4) {
        const code: string[] = []
        while (i < lines.length && (indentOf(lines[i]) >= 4 || isBlank(lines[i]))) {
          code.push(lines[i++].slice(4))
        }
        while (code.length && isBlank(code[code.length - 1])) code.pop()
        out.push({ kind: 'code', text: withTabs(code.join('\n')) })
        continue
      }

      const fence = openFence(line)
      if (fence) {
        const code: string[] = []
        i++
        while (i < lines.length && !closesFence(lines[i], fence)) {
          code.push(lines[i].slice(Math.min(fence.indent, indentOf(lines[i]))))
          i++
        }
        i++
        const language =
          this.rich && fence.info ? { language: decodeAll(unescape(fence.info), this.rich) } : {}
        out.push({ kind: 'code', text: withTabs(code.join('\n')), ...language })
        continue
      }

      const html = this.rich && HTML_BLOCKS.find(([start]) => start.test(line))
      if (html || (this.rich && isLoneTag(line))) {
        const end = html ? html[1] : undefined
        const from = i
        while (i < lines.length) {
          if (end ? end.test(lines[i]) : isBlank(lines[i])) break
          i++
        }
        if (end) i++
        const at = depth ? {} : { line: from }
        out.push({ kind: 'html', text: withTabs(lines.slice(from, i).join('\n').trimEnd()), ...at })
        continue
      }

      const heading = readHeading(line)
      if (heading) {
        const at = this.rich && !depth ? { line: i } : {}
        out.push({ kind: 'heading', level: heading.level, spans: this.inline(heading.text), ...at })
        i++
        continue
      }

      if (isRule(line)) {
        out.push({ kind: 'rule' })
        i++
        continue
      }

      if (depth < MAX_DEPTH && /^ {0,3}>/.test(line)) {
        const inner: string[] = []
        while (i < lines.length) {
          const quoted = /^ {0,3}> ?/.exec(lines[i])
          if (quoted) inner.push(expandTabs(lines[i].slice(quoted[0].length)))
          // a wrapped line may leave its > out
          else if (this.continues(lines[i], inner)) inner.push(lines[i])
          else break
          i++
        }
        out.push({ kind: 'quote', children: this.blocks(inner, depth + 1) })
        continue
      }

      const marker = depth < MAX_DEPTH ? readMarker(line) : null
      if (marker) {
        const { block, next } = this.list(lines, i, marker, depth)
        out.push(block)
        i = next
        continue
      }

      const table = readTableHead(line, lines[i + 1])
      if (table) {
        i += 2
        const rows: Span[][][] = []
        while (i < lines.length && !isBlank(lines[i]) && !interrupts(lines[i])) {
          const cells = splitRow(lines[i]).slice(0, table.head.length)
          rows.push(cells.map((cell) => this.inline(cell)))
          i++
        }
        out.push({
          kind: 'table',
          align: table.align,
          head: table.head.map((cell) => this.inline(cell)),
          rows,
        })
        continue
      }

      const defined = this.rich ? this.defineRich(lines, i) : Number(this.define(line))
      if (defined) {
        i += defined
        continue
      }

      i = this.paragraph(lines, i, out, depth)
    }
    this.spread = spread
    return out
  }

  /** `[label]: address "title"`, which is never shown itself. */
  private define(line: string): boolean {
    const match = /^ {0,3}\[([^[\]]{1,200})\]:[ \t]*(\S+)[ \t]*(["'(].*)?$/.exec(line)
    if (!match) return false
    const key = labelKey(match[1])
    const address = match[2].replace(/^<|>$/g, '')
    if (!this.definitions.has(key)) {
      this.definitions.set(key, { href: address })
    }
    return true
  }

  /** The same by the full rules, over several lines; gives how many it took. */
  private defineRich(lines: string[], from: number): number {
    if (!/^ {0,3}\[/.test(lines[from])) return 0
    let to = from
    while (to < lines.length && to < from + 20 && !isBlank(lines[to])) to++
    const found =
      /^ {0,3}\[((?:\\.|[^\\[\]]){1,999})\]:[ \t]*\n?[ \t]*(<(?:\\.|[^\\<>\n])*>|[^\s<]\S*)(?:(?:[ \t]+|[ \t]*\n[ \t]*)("(?:\\.|[^\\"])*"|'(?:\\.|[^\\'])*'|\((?:\\.|[^\\()])*\)))?[ \t]*(?:\n|$)/.exec(
        lines.slice(from, to).join('\n'),
      )
    if (!found?.[1].trim()) return 0
    const [whole, label, address, title] = found
    const key = labelKey(label)
    if (!this.definitions.has(key)) {
      this.definitions.set(key, {
        href: unescape(address.replace(/^<([\s\S]*)>$/, '$1')),
        title: title && unescape(title.slice(1, -1)),
      })
    }
    return whole.replace(/\n$/, '').split('\n').length
  }

  /** Whether an unmarked line carries on the paragraph that `before` ends with. */
  private continues(line: string, before: string[]): boolean {
    const last = before[before.length - 1]
    if (last === undefined || isBlank(line) || isBlank(last) || interrupts(line)) return false
    if (this.rich && HTML_BLOCKS.some(([start]) => start.test(line))) return false
    return !readHeading(last) && !isRule(last) && !openFence(last) && indentOf(last) < 4
  }

  private paragraph(lines: string[], from: number, out: Block[], depth: number): number {
    const text = [lines[from].trimStart()]
    let i = from + 1
    for (; i < lines.length; i++) {
      const line = lines[i]
      if (isBlank(line)) break
      const underline = indentOf(line) < 4 && /^ *(=+|-+) *$/.exec(line)
      if (underline) {
        const level = underline[1][0] === '=' ? 1 : 2
        const at = this.rich && !depth ? { line: from } : {}
        out.push({ kind: 'heading', level, spans: this.inline(text.join('\n')), ...at })
        return i + 1
      }
      if (interrupts(line) || readTableHead(line, lines[i + 1])) break
      if (this.rich && HTML_BLOCKS.some(([start]) => start.test(line))) break
      text.push(line.trimStart())
    }
    out.push({ kind: 'paragraph', spans: this.inline(text.join('\n')) })
    return i
  }

  private list(lines: string[], from: number, first: Marker, depth: number) {
    const items: ListItem[] = []
    let tight = true
    let i = from
    let marker: Marker | null = first

    while (marker) {
      const { width, indent }: Marker = marker
      const inner = [expandTabs(marker.rest)]
      let fence = openFence(inner[0])
      let blanks = 0
      i++
      for (; i < lines.length; i++) {
        const line = lines[i]
        if (isBlank(line)) {
          blanks++
          inner.push('')
          continue
        }
        const own = indentOf(line)
        // two spaces are enough to nest a list, whatever the width of the marker
        const nested = own >= indent + 2 && own < width && !fence && readMarker(line)
        if (own >= width || nested) {
          const body = line.slice(Math.min(own, width))
          if (fence) {
            if (closesFence(body, fence)) fence = null
          } else {
            fence = openFence(body)
          }
          inner.push(body)
          blanks = 0
          continue
        }
        if (!blanks && !fence && !readMarker(line) && this.continues(line, inner)) {
          inner.push(line.trimStart())
          continue
        }
        break
      }

      while (inner.length > 1 && inner[inner.length - 1] === '') inner.pop()
      const task = /^\[([ xX])\][ \t]+(?=\S)/.exec(inner[0])
      if (task) inner[0] = inner[0].slice(task[0].length)
      const children = this.blocks(inner, depth + 1)
      if (this.rich && this.spread) tight = false
      items.push(task ? { checked: task[1] !== ' ', children } : { children })
      // a gap between two paragraphs of an item loosens the list; one before a
      // nested list or a code block does not
      if (children.filter((child) => child.kind === 'paragraph').length > 1) tight = false

      const next: Marker | null = i < lines.length ? readMarker(lines[i]) : null
      marker =
        next && next.kind === first.kind && next.ordered === first.ordered && next.indent < width
          ? next
          : null
      if (marker && blanks) tight = false
    }

    const block: Block = {
      kind: 'list',
      ordered: first.ordered,
      start: first.number,
      tight,
      items,
    }
    return { block, next: i }
  }
}

export function parseMarkdown(source: string, rich?: Rich): Block[] {
  const reader = new Reader(rich)
  const split = source.replace(/^\uFEFF/, '').split(/\r\n?|\n/)
  const lines = (rich ? keepTabs(split) : split).map(expandTabs)
  const blocks = reader.blocks(lines, 0)
  reader.finish()
  return blocks
}
