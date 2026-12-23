import { unescapeHtml } from '../../dev/encode/entities'
import { parseMarkdown, type Block, type Rich } from '../../office/markdown'

/** Addresses that run something, or that hide what they hold. */
const UNSAFE = /^(?:javascript|vbscript|data|file):/i

/** An address fit for a page; one that could run a script leaves only its words. */
export function webAddress(raw: string, picture = false): string | undefined {
  // a picture cannot run anything, even when the page holds all of it
  if (picture && /^data:image\/[\w.+-]+[;,][^\s()<>"]*$/.test(raw)) return raw
  // browsers skip line breaks, tabs and control signs inside a scheme, so java\nscript: counts
  // oxlint-disable-next-line no-control-regex
  if (UNSAFE.test(raw.replace(/[\u0000-\u0020\u007f-\u00a0\u200b-\u200f\ufeff]/g, ''))) {
    return undefined
  }
  return raw
    .trim()
    .replace(/%(?![\da-f]{2})/gi, '%25')
    .replace(/[^\w.~!*'();:@&=+$,/?#%[\]-]/gu, (char) => {
      try {
        return encodeURIComponent(char)
      } catch {
        return '%EF%BF%BD'
      }
    })
    .replace(/[[\]]/g, encodeURIComponent)
}

const RICH: Rich = {
  address: webAddress,
  entity: (name) => {
    const { text, unknown } = unescapeHtml(`&${name};`)
    return unknown.length || text === `&${name};` ? undefined : text
  },
}

/** Markdown with everything in it that a web page can show. */
export const parseRich = (source: string): Block[] => parseMarkdown(source, RICH)

/** The front matter many notes and sites begin with, which is not part of the text. */
export function splitFrontMatter(source: string): { front: string; body: string } {
  const [front = ''] =
    /^\uFEFF?---[ \t]*\r?\n(?:(?!---[ \t]*$|\.\.\.[ \t]*$).*\r?\n)*?(?:---|\.\.\.)[ \t]*(?:\r?\n|$)/m.exec(
      source,
    ) ?? []
  // a rule at the top with another further down is not front matter unless it holds settings
  const real = source.startsWith(front) && /^[\w"'-]+\s*:/m.test(front)
  return real ? { front, body: source.slice(front.length) } : { front: '', body: source }
}

/** What GitHub makes of a heading for its address; a repeat gets a number. */
export function headingIds(): (text: string) => string {
  const used = new Map<string, number>()
  return (text) => {
    const base = text
      .trim()
      .toLowerCase()
      .replace(/[^\p{L}\p{M}\p{Nd}\p{Pc}\- ]/gu, '')
      .replace(/ /g, '-')
    let id = base
    let n = used.get(base) ?? 0
    while (used.has(id)) id = `${base}-${++n}`
    used.set(base, n)
    if (id !== base) used.set(id, 0)
    return id
  }
}
