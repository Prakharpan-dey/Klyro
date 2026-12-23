import { readLines, writeLines } from '../lineText'
import { isUnspaced } from '../words'

export interface WrapOptions {
  /** break long lines, make paragraphs anew at the width, or one line of each paragraph */
  mode: 'lines' | 'paragraphs' | 'join'
  width: number
  /** cut words longer than a whole line */
  breakWords: boolean
}

const WIDE =
  /[\u1100-\u115f\u2e80-\u303e\u3041-\u33ff\u3400-\u4dbf\u4e00-\u9fff\ua000-\ua4cf\uac00-\ud7a3\uf900-\ufaff\ufe30-\ufe6f\uff00-\uff60\uffe0-\uffe6]|\p{Emoji_Presentation}/u
// oxlint-disable-next-line no-control-regex -- plain ASCII, one column to a code
const PLAIN = /^[\x20-\x7e]*$/

const signs = new Intl.Segmenter(undefined, { granularity: 'grapheme' })
const words = new Intl.Segmenter(undefined, { granularity: 'word' })

/** Columns on a screen with letters of one width; Chinese signs and emoji take two. */
export function widthOf(text: string): number {
  if (PLAIN.test(text)) return text.length
  let width = 0
  for (const { segment } of signs.segment(text)) {
    if (WIDE.test(segment)) width += 2
    else if (!/^[\p{Cf}\p{Mn}]+$/u.test(segment)) width++
  }
  return width
}

/** Where a line may be broken: at spaces, and in Chinese or Thai between words too. */
function pieces(text: string): { text: string; space: boolean }[] {
  const out: { text: string; space: boolean }[] = []
  for (const chunk of text.split(/[^\S\u00a0\u202f]+/)) {
    if (!chunk) continue
    if (!isUnspaced(chunk)) {
      out.push({ text: chunk, space: true })
      continue
    }
    let first = true
    for (const { segment, isWordLike } of words.segment(chunk)) {
      // a comma or a full stop never starts a line
      if (!first && !isWordLike && /^[\p{P}\p{M}]+$/u.test(segment) && !/^\p{Ps}/u.test(segment)) {
        out[out.length - 1].text += segment
      } else out.push({ text: segment, space: first })
      first = false
    }
  }
  return out
}

/** The marks quotes and comments start with. In code # and * do so too; elsewhere they are headings and lists. */
function marksOf(name: string): RegExp {
  const more = /\.(?:py|sh|bash|rb|ya?ml|toml|conf|env|ini|r|pl|ps1)$/i.test(name)
    ? '|#+'
    : /\.(?:[cm]?[jt]sx?|java|c|h|cpp|hpp|cs|css|scss|less|php|go|rs|kt|swift)$/i.test(name)
      ? '|\\*(?!/)'
      : ''
  return new RegExp(`^\\s*(?:(?:>|//${more})\\s*)*`)
}

/** The marks a line starts with, and what the lines below it get in their place. */
function leadOf(line: string, marks: RegExp): { lead: string; rest: string; hang: string } {
  const [lead] = marks.exec(line)!
  const body = line.slice(lead.length)
  const [mark] = /^(?:[-*+•]|\d{1,3}[.)])\s+/.exec(body) ?? ['']
  return { lead: lead + mark, rest: body.slice(mark.length), hang: lead + ' '.repeat(mark.length) }
}

function wrapLine(line: string, { width, breakWords }: WrapOptions, marks: RegExp): string[] {
  if (widthOf(line) <= width) return [line.trimEnd()]
  const { lead, rest, hang } = leadOf(line, marks)
  const out: string[] = []
  let now = lead
  let used = widthOf(lead)
  let empty = true
  const turn = () => {
    out.push(now.trimEnd())
    now = hang
    used = widthOf(hang)
    empty = true
  }
  for (const piece of pieces(rest)) {
    const gap = piece.space && !empty ? 1 : 0
    let size = widthOf(piece.text)
    if (!empty && used + gap + size > width) turn()
    let { text } = piece
    if (breakWords && used + size > width) {
      const room = Math.max(2, width - used)
      let part = ''
      let wide = 0
      for (const { segment } of signs.segment(text)) {
        const own = widthOf(segment)
        if (part && wide + own > Math.max(2, empty ? width - used : room)) {
          now += part
          turn()
          part = ''
          wide = 0
        }
        part += segment
        wide += own
      }
      text = part
      size = wide
    }
    now += (piece.space && !empty ? ' ' : '') + text
    used += (piece.space && !empty ? 1 : 0) + size
    empty = false
  }
  out.push(now.trimEnd())
  return out
}

const STARTS = /^\s*(?:[-*+•]\s|\d{1,3}[.)]\s|#{1,6}\s)/

/** Lines of one paragraph as one line. A list item or a change of quoting starts another. */
function joinParagraphs(lines: string[], marksAt: RegExp): string[] {
  const out: string[] = []
  let quote: string | undefined
  for (const line of lines) {
    const [lead] = marksAt.exec(line)!
    const body = line.slice(lead.length)
    const marks = lead.replace(/\s/g, '')
    if (!body.trim()) {
      out.push(line.trimEnd())
      quote = undefined
    } else if (quote === marks && !STARTS.test(body)) {
      const last = out.at(-1)!
      const tight = isUnspaced(last.slice(-1)) && isUnspaced(body[0])
      out[out.length - 1] = `${last}${tight ? '' : ' '}${body.trim()}`
    } else {
      out.push(line.trimEnd())
      // the line under a heading is not more of the heading
      quote = /^#{1,6}\s/.test(body) ? undefined : marks
    }
  }
  return out
}

/** `name` of the file says whether it is code, with comments to keep. */
export function wrapText(text: string, options: WrapOptions, name = ''): string {
  const marks = marksOf(name)
  const read = readLines(text)
  const lines = options.mode === 'lines' ? read.lines : joinParagraphs(read.lines, marks)
  return writeLines(
    options.mode === 'join' ? lines : lines.flatMap((line) => wrapLine(line, options, marks)),
    read,
  )
}
