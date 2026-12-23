import { spansText, type Block } from '../../office/markdown'
import { headingIds, parseRich, splitFrontMatter } from './parse'
import { visible } from './toHtml'
import { writeSpans } from './write'

export interface TocOptions {
  /** which headings, from 1 to 6 */
  from: number
  to: number
  numbered: boolean
  /** the whole text with the contents in it, and not only the contents */
  place: boolean
}

const OPEN = '<!-- toc -->'
const CLOSE = '<!-- tocstop -->'

export interface Toc {
  text: string
  headings: number
  notes: string[]
}

export function tableOfContents(source: string, options: TocOptions): Toc {
  const { front, body: whole } = splitFrontMatter(source)
  const windows = whole.includes('\r\n')
  const lines = whole.split(/\r\n|\n|\r/)
  // contents put in earlier are taken out first, and their place is remembered
  const { open, close } = findMarks(lines)
  if (open !== undefined && close !== undefined) lines.splice(open, close - open + 1, OPEN)
  const blocks = parseRich(lines.join('\n'))

  const idOf = headingIds()
  const all: { level: number; words: string; id: string }[] = []
  const gather = (some: Block[], listed: boolean) => {
    for (const block of some) {
      if (block.kind === 'quote') gather(block.children, false)
      if (block.kind === 'list') for (const { children } of block.items) gather(children, false)
      if (block.kind !== 'heading') continue
      // every heading takes its address, listed or not, or repeats would be numbered wrongly
      const id = idOf(spansText(visible(block.spans)))
      // the words are a link already, and links do not nest
      const plain = visible(block.spans).map((span) => ({
        ...span,
        href: undefined,
        link: undefined,
        title: undefined,
      }))
      if (listed)
        all.push({
          level: block.level,
          words: writeSpans(plain, STYLE, true).replace(/\s+/g, ' '),
          id,
        })
    }
  }
  gather(blocks, true)
  const wanted = all.filter(
    ({ level, words }) => words && level >= options.from && level <= options.to,
  )
  const notes: string[] = []
  if (!wanted.length) {
    notes.push(
      all.length
        ? 'None of its headings are of the levels chosen.'
        : 'There are no headings in it. A heading starts with # and a space.',
    )
  }
  const depths = depthsOf(wanted.map(({ level }) => level))
  const counts: number[] = []
  /** how far in the words of each depth start, which is where the next one begins */
  const starts: number[] = [0]
  const made = wanted.map(({ words, id }, i) => {
    const depth = depths[i]
    counts.length = depth + 1
    counts[depth] = (counts[depth] ?? 0) + 1
    const mark = options.numbered ? `${counts[depth]}.` : '-'
    starts[depth + 1] = starts[depth] + mark.length + 1
    return `${' '.repeat(starts[depth])}${mark} [${words}](#${id})`
  })
  const toc = made.join('\n')
  if (!options.place) return { text: toc && `${toc}\n`, headings: wanted.length, notes }

  const block = [OPEN, '', ...made, ...(made.length ? [''] : []), CLOSE]
  if (open !== undefined) {
    lines.splice(open, 1, ...block)
    if (close !== undefined) notes.push('The contents that were there are replaced.')
  } else {
    const first = blocks.find((each) => each.kind === 'heading' && each.level === 1)
    const at = first?.kind === 'heading' && first.line !== undefined ? first.line : -1
    // a title underlined with === takes two lines
    const after = at < 0 ? 0 : at + (/^ {0,3}=+\s*$/.test(lines[at + 1] ?? '') ? 2 : 1)
    let rest = after
    while (rest < lines.length && !lines[rest].trim()) rest++
    lines.splice(after, rest - after, ...(after ? [''] : []), ...block, '')
  }
  return { text: front + lines.join(windows ? '\r\n' : '\n'), headings: wanted.length, notes }
}

/** The lines the contents stand between. Only lines of their own count, and none inside code. */
function findMarks(lines: string[]): { open?: number; close?: number } {
  let fence = ''
  let open: number | undefined
  for (const [i, line] of lines.entries()) {
    const mark = /^[\s>]*(`{3,}|~{3,})/.exec(line)?.[1]
    if (mark && !fence) fence = mark
    else if (mark && mark[0] === fence[0] && mark.length >= fence.length) fence = ''
    if (fence || mark) continue
    const starts = /^ {0,3}<!-- *toc *-->\s*(<!-- *(?:tocstop|\/toc) *-->)?\s*$/i.exec(line)
    if (open === undefined && starts) {
      open = i
      if (starts[1]) return { open, close: i }
    } else if (open !== undefined && /^\s*<!-- *(?:tocstop|\/toc) *-->\s*$/i.test(line)) {
      return { open, close: i }
    }
  }
  return { open }
}

const STYLE = { bullet: '-', emphasis: '*' } as const

/** Steps without gaps: a text that jumps from ## to #### still goes in one step at a time. */
function depthsOf(levels: number[]): number[] {
  const open: number[] = []
  return levels.map((level) => {
    while (open.length && open[open.length - 1] >= level) open.pop()
    open.push(level)
    return open.length - 1
  })
}
