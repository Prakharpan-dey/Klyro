import type { Block, Span } from '../../office/markdown'
import { widthOf } from '../change/wrap'
import { nestSpans, type Mark } from './spans'
import { parseRich, webAddress } from './parse'

export interface WriteOptions {
  bullet: '-' | '*' | '+'
  emphasis: '*' | '_'
}

const SIGN = { italic: (o: WriteOptions) => o.emphasis, bold: () => '**', strike: () => '~~' }
const TAG = { italic: 'em', bold: 'strong', strike: 'del' }

/** How careful to be: what is only sometimes a mark is written as it is at first. */
type Care = 'light' | 'full' | 'tags'

function escapeWords(given: string, care: Care): string {
  // an empty line would end the paragraph
  const text = given.replace(/\s*\n\s*/g, '\n')
  if (care !== 'light') return text.replace(/[\\`*_[\]<>~&|#]/g, '\\$&')
  // an address with _ or * in it is read as an address, so it needs no care
  return text
    .split(/(https?:\/\/[^\s<>[\]()`]+)/)
    .map((part, i) => (i % 2 ? part : escapeLight(part)))
    .join('')
}

const escapeLight = (text: string) =>
  text
    .replace(/[\\`*]/g, '\\$&')
    .replace(/(?<![\p{L}\p{N}])_|_(?![\p{L}\p{N}])/gu, '\\_')
    .replace(/<(?=[a-z/!?])/gi, '\\<')
    .replace(/&(?=#?\w{1,32};)/g, '\\&')
    .replace(/~~/g, '\\~\\~')
    .replace(/\[(?=[^\]\n]*\](?:[([:]|$))/g, '\\[')

/** Signs that would make a heading, a list or a rule at the start of a line. */
const escapeStart = (line: string) =>
  line
    .replace(/^(\s*)(#{1,6}(?=\s|$)|[-+](?=\s|$)|>)/, '$1\\$2')
    .replace(/^(\s*\d{1,9})([.)])(?=\s|$)/, '$1\\$2')
    .replace(/^(\s*)(=+|-+)(\s*)$/, '$1\\$2$3')
    .replace(/^(\s*)([-_]\s*){3,}$/, (whole) => whole.replace(/\S/, '\\$&'))

function codeSpan(text: string): string {
  const longest = Math.max(0, ...(text.match(/`+/g) ?? []).map((run) => run.length))
  const fence = '`'.repeat(longest + 1)
  const pad = /^`|`$|^ .* $/.test(text) ? ' ' : ''
  return `${fence}${pad}${text}${pad}${fence}`
}

const address = (href: string) =>
  /[\s()<>]/.test(href) || !href ? `<${href.replace(/[<>\n]/g, encodeURIComponent)}>` : href
const titled = (title: string | undefined) =>
  title ? ` "${title.replace(/[\\"]/g, '\\$&').replace(/\s*\n\s*/g, ' ')}"` : ''

/** Spaces at the edge of a style would keep its marks from being read, so they move out of it. */
function moveSpaces(spans: Span[]): Span[] {
  const styled = ({ bold, italic, strike, href }: Span) =>
    Boolean(bold || italic || strike || href !== undefined)
  return spans.flatMap((span) => {
    if (!styled(span) || span.code || span.src !== undefined || span.breaks) return [span]
    const [, lead, words, tail] = /^(\s*)([\s\S]*?)(\s*)$/.exec(span.text)!
    if (!lead && !tail) return [span]
    const inner = (text: string): Span[] => (text ? [{ text }] : [])
    // between two pieces of the same style the space may stay styled; outside it does no harm
    return [...inner(lead), ...(words ? [{ ...span, text: words }] : []), ...inner(tail)]
  })
}

/** Plain spaces between two pieces of one style join them again: **a** **b** is **a b**. */
function heal(spans: Span[]): Span[] {
  const out: Span[] = []
  spans.forEach((span, i) => {
    const before = out.at(-1)
    const after = spans[i + 1]
    const blank = span.breaks || /^\s+$/.test(span.text)
    const gap = blank && before && after && span.href === undefined && !span.code
    if (gap) {
      const both = (mark: 'bold' | 'italic' | 'strike') => Boolean(before[mark] && after[mark])
      const link =
        before.href !== undefined && before.href === after.href && before.link === after.link
      out.push({
        ...span,
        ...(both('bold') && { bold: true }),
        ...(both('italic') && { italic: true }),
        ...(both('strike') && { strike: true }),
        ...(link && { href: before.href, title: before.title, link: before.link }),
      })
    } else out.push(span)
  })
  return out
}

function inline(spans: Span[], options: WriteOptions, care: Care): string {
  let out = ''
  /** links that say nothing but their address, which can be written as <address> */
  const bare = (span: Span) => {
    if (span.href === undefined || span.title || span.code || span.src !== undefined) return false
    const { text } = span
    if (/[\s<>]/.test(text) || !text) return false
    if (/^[\w.+-]+@[\w-]+(?:\.[\w-]+)+$/.test(text)) return span.href === `mailto:${text}`
    return /^[a-z][a-z\d+.-]{1,31}:/i.test(text) && webAddress(text) === span.href
  }
  const alone = new Set(
    spans.filter(
      (span, i) =>
        bare(span) &&
        [spans[i - 1], spans[i + 1]].every(
          (next) => next?.href !== span.href || next?.link !== span.link,
        ),
    ),
  )
  const link = (span: Span) => `](${address(span.href!)}${titled(span.title)})`
  const mark = (name: Exclude<Mark, 'link'>, close: boolean) =>
    care === 'tags' ? `<${close ? '/' : ''}${TAG[name]}>` : SIGN[name](options)
  nestSpans(spans, {
    open: (name, span) => {
      if (name !== 'link') out += mark(name, false)
      else if (alone.has(span)) out += '<'
      // ![ would be a picture
      else out = `${out.replace(/(?<!\\)!$/, '\\!')}[`
    },
    close: (name, span) => {
      if (name !== 'link') out += mark(name, true)
      else out += alone.has(span) ? '>' : link(span)
    },
    text: (span) => {
      if (span.breaks) out += '\\\n'
      else if (span.html) out += span.text
      else if (span.code) out += codeSpan(span.text)
      else if (span.src !== undefined) {
        const alt = span.text.replace(/[\\[\]]/g, '\\$&').replace(/\s*\n\s*/g, ' ')
        out += `![${alt}](${address(span.src)}${titled(span.href === undefined ? span.title : undefined)})`
      } else out += alone.has(span) ? span.text : escapeWords(span.text, care)
    },
  })
  return out
}

const shape = (spans: Span[]) => {
  // the same words in the same styles, however they were cut into pieces
  const pieces: string[] = []
  let last = ''
  for (const each of spans) {
    // an address on its own is a link whether anybody said so or not
    const own = each.href !== undefined && webAddress(each.text) === each.href
    const s = own ? { ...each, href: undefined } : each
    const style = JSON.stringify([
      s.bold ?? 0,
      s.italic ?? 0,
      s.strike ?? 0,
      s.code ?? 0,
      s.href ?? 0,
      s.src ?? 0,
      s.breaks ?? 0,
    ])
    if (style === last) pieces[pieces.length - 1] += s.text
    else pieces.push(style + s.text)
    last = style
  }
  return pieces.join('\n').replace(/\s+/g, ' ')
}

/**
 * Words with their marks. Whether a sign is a mark depends on what is around
 * it, so the result is read back, and written more carefully if it reads wrong.
 */
export function writeSpans(given: Span[], options: WriteOptions, oneLine = false): string {
  const spans = heal(moveSpaces(given))
  const wanted = shape(trimEdges(spans))
  let made = ''
  for (const care of ['light', 'full', 'tags'] as const) {
    made = inline(spans, options, care).trim()
    if (oneLine) made = made.replace(/\\\n/g, '<br>').replace(/\s*\n\s*/g, ' ')
    else made = made.split('\n').map(escapeStart).join('\n')
    // long texts are rare in one paragraph, and reading them twice is quick
    const [block, ...more] = parseRich(made)
    const read = !made
      ? ''
      : !more.length && block?.kind === 'paragraph'
        ? shape(block.spans)
        : null
    if (read === wanted) break
    if (oneLine && spans.some(({ breaks }) => breaks)) break
  }
  return made
}

function trimEdges(spans: Span[]): Span[] {
  const out = spans.map((span) => ({ ...span }))
  const plain = (span: Span | undefined) =>
    span && !span.code && !span.breaks && span.src === undefined
  while (out.length && plain(out[0]) && !(out[0].text = out[0].text.trimStart())) out.shift()
  while (out.length && plain(out.at(-1)) && !(out.at(-1)!.text = out.at(-1)!.text.trimEnd()))
    out.pop()
  return out
}

/** A table with its columns lined up, as wide as their widest cell. */
export function writeTable(
  head: string[],
  rows: string[][],
  align: ('left' | 'center' | 'right' | undefined)[],
): string {
  const cells = [head, ...rows].map((row) => head.map((_, i) => row[i] ?? ''))
  const widths = head.map((_, i) => Math.max(3, ...cells.map((row) => widthOf(row[i]))))
  const pad = (text: string, i: number) => {
    const room = widths[i] - widthOf(text)
    const before = align[i] === 'right' ? room : align[i] === 'center' ? room >> 1 : 0
    return ' '.repeat(before) + text + ' '.repeat(room - before)
  }
  const row = (each: string[]) => `| ${each.map(pad).join(' | ')} |`
  const rule = widths.map((width, i) => {
    const dashes = '-'.repeat(width - Number(align[i] === 'center') - Number(Boolean(align[i])))
    if (!align[i]) return dashes
    return `${align[i] !== 'right' ? ':' : ''}${dashes}${align[i] !== 'left' ? ':' : ''}`
  })
  return [row(cells[0]), `| ${rule.join(' | ')} |`, ...cells.slice(1).map(row)].join('\n')
}

export const escapeCell = (text: string) => text.replace(/(?<!\\)\|/g, '\\|')

export function writeBlocks(blocks: Block[], options: WriteOptions, tight = false): string {
  const out: string[] = []
  blocks.forEach((block, i) => {
    let made = one(block, options)
    const before = blocks[i - 1]
    // two lists in a row, or two rows of indented lines, would be read as one
    if (block.kind === 'list' && before?.kind === 'list' && before.ordered === block.ordered) {
      made = `<!-- -->\n\n${made}`
    }
    if (made || block.kind === 'paragraph') out.push(made)
  })
  return out.filter(Boolean).join(tight ? '\n' : '\n\n')
}

const indent = (text: string, by: string) => text.replace(/\n(?!\n|$)/g, `\n${by}`)

function one(block: Block, options: WriteOptions): string {
  switch (block.kind) {
    case 'heading': {
      const words = writeSpans(block.spans, options, true)
      return words ? `${'#'.repeat(block.level)} ${words.replace(/(\s)(#+)$/, '$1\\$2')}` : ''
    }
    case 'paragraph':
      return writeSpans(block.spans, options)
    case 'code': {
      const longest = Math.max(
        2,
        ...(block.text.match(/^ {0,3}`{3,}/gm) ?? []).map((run) => run.trim().length),
      )
      // a name with a ` in it can only stand after the other kind of fence
      const fence = block.language?.includes('`') ? '~~~~' : '`'.repeat(longest + 1)
      return `${fence}${block.language ?? ''}\n${block.text}${block.text ? '\n' : ''}${fence}`
    }
    case 'html':
      return block.text
    case 'rule':
      return '---'
    case 'quote':
      return writeBlocks(block.children, options)
        .split('\n')
        .map((line) => (line ? `> ${line}` : '>'))
        .join('\n')
    case 'list':
      return block.items
        .map(({ checked, children }, i) => {
          const mark = block.ordered ? `${block.start + i}.` : options.bullet
          const box = checked === undefined ? '' : checked ? '[x] ' : '[ ] '
          const by = ' '.repeat(mark.length + 1)
          const inside = writeBlocks(children, options, block.tight)
          // "- ---" is one long rule and not a rule in a list
          const words = children[0]?.kind === 'rule' ? inside.replace('---', '***') : inside
          return `${mark} ${box}${indent(words, by)}`.trimEnd()
        })
        .join(block.tight ? '\n' : '\n\n')
    case 'table': {
      const cell = (spans: Span[]) => escapeCell(writeSpans(spans, options, true))
      return writeTable(
        block.head.map(cell),
        block.rows.map((row) => row.map(cell)),
        block.align.map((align) => (align === 'left' ? undefined : align)),
      )
    }
  }
}
