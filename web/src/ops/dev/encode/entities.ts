import { wellFormed } from '../made'
import { NAMES, WITHOUT_SEMICOLON } from './entityNames'

const byName = new Map(
  NAMES.trim()
    .split(' ')
    .map((pair) => {
      const [name, codes] = pair.split('=')
      return [name, String.fromCodePoint(...codes.split('_').map((c) => parseInt(c, 16)))]
    }),
)
const loose = new Set(WITHOUT_SEMICOLON.trim().split(' '))

/** For writing, the name people know: &eacute; and not one of its rarer twins. */
const byText = new Map<string, string>()
for (const [name, text] of byName) {
  const known = byText.get(text)
  const better =
    !known ||
    (loose.has(name) && !loose.has(known)) ||
    (loose.has(name) === loose.has(known) && name.length < known.length)
  if (better) byText.set(text, name)
}
for (const [text, name] of [
  ['&', 'amp'],
  ['<', 'lt'],
  ['>', 'gt'],
  ['"', 'quot'],
  ['…', 'hellip'],
  ['–', 'ndash'],
  ['—', 'mdash'],
]) {
  byText.set(text, name)
}

export interface EntityOptions {
  /** only what HTML needs, or everything outside plain English letters too */
  what: 'needed' | 'all'
  style: 'name' | 'decimal' | 'hex'
}

const MARKS: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  // &apos; is newer than the rest and old mail programs show it as it is
  "'": '&#39;',
}

export function escapeHtml(text: string, { what, style }: EntityOptions): string {
  const marked = wellFormed(text).replace(/[&<>"']/g, (c) => MARKS[c])
  if (what === 'needed') return marked
  return marked.replace(/[^\n\r\t -~]/gu, (char) => {
    const code = char.codePointAt(0)!
    const name = style === 'name' && byText.get(char)
    if (name) return `&${name};`
    return style === 'hex' ? `&#x${code.toString(16).toUpperCase()};` : `&#${code};`
  })
}

/** Numbers 128 to 159 mean Windows letters, as every browser reads them. */
const WINDOWS =
  '\u20AC\x81\u201A\u0192\u201E\u2026\u2020\u2021\u02C6\u2030\u0160\u2039\u0152\x8D\u017D\x8F' +
  '\x90\u2018\u2019\u201C\u201D\u2022\u2013\u2014\u02DC\u2122\u0161\u203A\u0153\x9D\u017E\u0178'

function byNumber(code: number): string {
  if (!code || code > 0x10ffff || (code >= 0xd800 && code <= 0xdfff)) return '\uFFFD'
  if (code >= 0x80 && code <= 0x9f) return WINDOWS[code - 0x80]
  return String.fromCodePoint(code)
}

export function unescapeHtml(text: string): { text: string; unknown: string[] } {
  const unknown = new Set<string>()
  const made = text.replace(
    /&(?:#x([\da-f]+);?|#(\d+);?|([a-z][a-z\d]*)(;?))/gi,
    (whole, hex: string, decimal: string, name: string, end: string) => {
      if (hex) return byNumber(parseInt(hex, 16))
      if (decimal) return byNumber(Number(decimal))
      if (end) {
        const known = byName.get(name)
        if (known !== undefined) return known
      }
      // &copy2026 is © and then 2026: the longest old name at the start counts
      for (let n = name.length; n > 1; n--) {
        const start = name.slice(0, n)
        if (loose.has(start)) return byName.get(start)! + name.slice(n) + end
      }
      if (end) unknown.add(whole)
      return whole
    },
  )
  return { text: made, unknown: [...unknown] }
}
