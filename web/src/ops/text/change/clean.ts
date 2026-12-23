import { count } from '../../dev/made'
import { findHidden, removeHidden } from '../../dev/encode/unicode'
import { mixedNote, readLines, writeLines } from '../lineText'
import { isUnspaced } from '../words'

export interface CleanTextOptions {
  /** spaces at the ends of lines */
  ends: boolean
  /** spaces at the start of lines */
  starts: boolean
  /** several spaces into one */
  inner: boolean
  blank: 'keep' | 'one' | 'none'
  /** characters nobody can see */
  hidden: boolean
  /** lines broken by a PDF or an email back into paragraphs */
  unwrap: boolean
  /** the > in front of quoted emails */
  quoted: boolean
  /** curly quotes, long dashes and … as a keyboard has them */
  plain: boolean
  accents: boolean
}

export interface Cleaned {
  text: string
  notes: string[]
}

const PLAIN: [RegExp, string][] = [
  [/[\u2018\u2019\u201a\u201b\u2032]/g, "'"],
  [/[\u201c\u201d\u201e\u201f\u2033]/g, '"'],
  [/[\u2010-\u2015\u2212]/g, '-'],
  [/\u2026/g, '...'],
]
const LATIN: Record<string, string> = {
  ß: 'ss',
  ẞ: 'SS',
  æ: 'ae',
  Æ: 'AE',
  œ: 'oe',
  Œ: 'OE',
  ø: 'o',
  Ø: 'O',
  đ: 'd',
  Đ: 'D',
  ð: 'd',
  Ð: 'D',
  þ: 'th',
  Þ: 'Th',
  ł: 'l',
  Ł: 'L',
  ı: 'i',
  ħ: 'h',
  Ħ: 'H',
  ŧ: 't',
  Ŧ: 'T',
}

/** Latin letters without their accents. In Hindi and others the marks are vowels, and stay. */
export function plainLatin(text: string): string {
  return text
    .normalize('NFD')
    .replace(/(\p{Script=Latin})\p{M}+/gu, '$1')
    .normalize('NFC')
    .replace(/[ßẞæÆœŒøØđĐðÐþÞłŁıħĦŧŦ]/g, (letter) => LATIN[letter])
}

const LIST_ITEM = /^\s*(?:[-*+•·▪◦‣–—]\s|\(?(?:\d{1,3}|[a-z]|[ivx]{1,4})[.)]\s|#{1,6}\s|\|)/i

/**
 * A line that a page or an email broke because it was full is nearly as long as
 * the others; one that stops well short of them ends its paragraph.
 */
function joinBroken(lines: string[]) {
  const lengths = lines.map((line) => line.trim().length).filter(Boolean)
  lengths.sort((a, b) => a - b)
  const full = Math.max(35, (lengths[Math.floor(lengths.length * 0.9)] ?? 0) * 0.65)
  /** each paragraph in the pieces it is made of; joining them one by one would be slow */
  const out: string[][] = []
  let joined = 0
  const hyphens: string[] = []
  let open = false
  let before = ''
  for (const line of lines) {
    const [quote] = /^\s{0,3}(?:>\s?)*/.exec(line)!
    const marks = quote.replace(/\s/g, '')
    const next = line.slice(quote.length).trim()
    if (open && next && marks === before && !LIST_ITEM.test(line.slice(quote.length))) {
      const parts = out.at(-1)!
      const last = parts.at(-1)!
      joined++
      const broken = /[\p{L}\p{M}]*\p{L}[-\u2010\u00ad]$/u.exec(last)
      const [word] = /\S*$/.exec(last)!
      // an address, state-of-the-art, or "in- and output": there the dash is a part of it
      if (broken && /:\/\/|.-.*-$/.test(word)) parts.push(next)
      else if (broken && /^\p{Ll}/u.test(next) && !/^(?:und|oder|and|or|to|bis)\s/.test(next)) {
        hyphens.push(broken[0].slice(0, -1) + /^[\p{L}\p{M}]+/u.exec(next)![0])
        parts[parts.length - 1] = last.slice(0, -1)
        parts.push(next)
      } else {
        const tight = isUnspaced(last.slice(-1)) && isUnspaced(next[0])
        parts.push(tight ? next : ` ${next}`)
      }
    } else out.push([line.trimEnd()])
    before = marks
    open = Boolean(next) && next.length >= full && !/^\s*(?:#{1,6}\s|\|)/.test(line)
  }
  return { lines: out.map((parts) => parts.join('')), joined, hyphens }
}

export function cleanText(source: string, options: CleanTextOptions): Cleaned {
  const notes: string[] = []
  let text = source
  const swap = (pattern: RegExp, by: string) => {
    let n = 0
    text = text.replace(pattern, () => {
      n++
      return by
    })
    return n
  }

  // a soft hyphen at the end of a line can be seen there, and is what broke the word
  if (options.unwrap) text = text.replace(/\u00ad(?=\r?\n)/g, '-')
  if (options.hidden) {
    const found = findHidden(text).reduce((sum, each) => sum + each.count, 0)
    if (found) {
      text = removeHidden(text)
      notes.push(`${count(found, 'hidden character')} taken out or made an ordinary space.`)
    }
  }
  if (options.plain) {
    const n = PLAIN.reduce((sum, [pattern, by]) => sum + swap(pattern, by), 0)
    if (n)
      notes.push(
        `${n === 1 ? '1 quote or dash' : `${n.toLocaleString('en')} quotes and dashes`} made plain.`,
      )
  }
  if (options.accents) {
    const made = plainLatin(text)
    if (made !== text.normalize('NFC')) notes.push('Accents taken off.')
    text = made
  }

  const read = readLines(text)
  let { lines } = read
  if (read.mixed) notes.push(mixedNote(read))
  const each = (work: (line: string) => string) => {
    let n = 0
    lines = lines.map((line) => {
      const made = work(line)
      if (made !== line) n++
      return made
    })
    return n
  }
  if (options.quoted) {
    const n = each((line) => line.replace(/^\s{0,3}(?:>\s?)+/, ''))
    if (n) notes.push(`${count(n, 'line')} no longer quoted.`)
  }
  if (options.ends) {
    const n = each((line) => line.trimEnd())
    if (n) notes.push(`${count(n, 'line')} had spaces at the end.`)
  }
  if (options.starts) {
    const n = each((line) => line.replace(/^\s+/, ''))
    if (n) notes.push(`${count(n, 'line')} had spaces at the start.`)
  }
  if (options.unwrap) {
    const made = joinBroken(lines)
    lines = made.lines
    if (made.joined) {
      const { hyphens } = made
      notes.push(`${count(made.joined, 'line')} joined to the one before.`)
      if (hyphens.length) {
        const some = [...new Set(hyphens)].slice(0, 5).join(', ')
        notes.push(
          `${count(hyphens.length, 'word')} joined at a hyphen, so check ${hyphens.length === 1 ? 'it' : 'them'}: ${some}${hyphens.length > 5 ? '…' : '.'}`,
        )
      }
    }
  }
  if (options.inner) {
    // the spaces a line starts with are its indent, and tabs part columns
    const n = each((line) => line.replace(/(\S)[^\S\r\n\t]{2,}(?=\S)/g, '$1 '))
    if (n) notes.push(`${count(n, 'line')} had several spaces in a row.`)
  }
  if (options.blank !== 'keep') {
    const before = lines.length
    const empty = (line: string | undefined) => line !== undefined && !line.trim()
    lines = lines.filter((line, i) =>
      options.blank === 'none' ? !empty(line) : !(empty(line) && (i === 0 || empty(lines[i - 1]))),
    )
    while (lines.length && empty(lines.at(-1))) lines.pop()
    const gone = before - lines.length
    if (gone) notes.push(`${count(gone, 'empty line')} taken out.`)
  }
  const made = writeLines(lines, read)
  return { text: made, notes: made === source ? ['There was nothing to clean up.'] : notes }
}
