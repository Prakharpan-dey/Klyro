import { unescapeHtml } from '../dev/encode/entities'
import type { Paragraph } from './layout'

/**
 * Turns markup into paragraphs.
 *
 * Deliberately a scanner rather than `DOMParser`: the same code then runs in a
 * worker and under the test suite, which has no document. It also cannot be
 * made to fetch anything, which matters for a tool whose whole claim is that
 * the file stays on the machine — handing untrusted markup to the browser's
 * parser invites it to resolve images and stylesheets over the network.
 *
 * Block elements become paragraphs, and the rest of the markup is discarded. That is
 * the honest limit of converting a page to a PDF without a layout engine.
 */

export const decodeHtml = (text: string): string =>
  unescapeHtml(text).text.replaceAll('\u00a0', ' ')

/** What starts on a line of its own. Anything else, such as <b>, may stand inside a word. */
const BLOCKS = new Set(
  `address article aside blockquote body caption center dd details dialog div dl dt fieldset
   figcaption figure footer form h1 h2 h3 h4 h5 h6 header hr legend li main nav ol option p pre
   section summary table tbody td tfoot th thead tr ul`.split(/\s+/),
)
const LOOSE = new Set(['li', 'dt', 'dd', 'tr', 'td', 'th', 'option'])
/** A tag; a > in a quoted value does not end it, and a < before a space starts none. */
const TAG = /(<[/!?]?[a-z](?:[^<>"'=]|=\s*"[^"]*"|=\s*'[^']*'|=(?!\s*(?:"[^"]*"|'[^']*'))|["'])*>)/i
const STYLES: Record<string, Paragraph['style']> = {
  h1: 'h1',
  h2: 'h2',
  h3: 'h3',
  h4: 'h3',
  h5: 'h3',
  h6: 'h3',
  blockquote: 'quote',
  pre: 'code',
}

export function htmlToParagraphs(html: string): Paragraph[] {
  // scripts, styles and comments carry no reading matter, and their contents
  // would otherwise be stripped of tags and printed as text
  const body = html
    .replace(/<!--[^]*?-->/g, '')
    .replace(/<(script|style|head|title|svg|template|noscript|iframe)\b[^>]*\/>/gi, '')
    .replace(/<(script|style|head|title|svg|template|noscript|iframe)\b[^]*?<\/\1>/gi, '')

  const out: Paragraph[] = []
  const open: string[] = []
  let text = ''
  let bullet = false

  const flush = () => {
    // tags are gone by now and entities come second: decoding first would turn a
    // written-out `&lt;b&gt;` into something taken for a tag
    const decoded = decodeHtml(text)
    text = ''
    const kept = open.includes('pre') ? decoded.trim() : decoded.replace(/\s+/g, ' ').trim()
    if (!kept) return
    const styled = open.findLast((tag) => Object.hasOwn(STYLES, tag))
    out.push({ text: bullet ? `• ${kept}` : kept, style: styled ? STYLES[styled] : 'body' })
    bullet = false
  }

  // every other piece is a tag
  body.split(TAG).forEach((piece, i) => {
    if (i % 2 === 0) {
      text += piece
      return
    }
    const [, closes, given] = /^<(\/?)([a-z][\w:-]*)/i.exec(piece) ?? []
    const tag = given?.toLowerCase()
    if (tag === 'br') text += ' '
    if (!tag || !BLOCKS.has(tag)) return
    flush()
    // people leave these open, and the next one ends them
    if (!closes && (open.at(-1) === 'p' || (open.at(-1) === tag && LOOSE.has(tag)))) open.pop()
    if (closes) {
      const at = open.lastIndexOf(tag)
      if (at >= 0) open.length = at
    } else if (tag !== 'hr' && !piece.endsWith('/>')) open.push(tag)
    if (tag === 'li') bullet = !closes
  })
  flush()
  return out
}

/** The document title, used to name the PDF when the file itself is unnamed. */
export function htmlTitle(html: string): string | undefined {
  return decodeHtml(/<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1] ?? '')
    .replace(/\s+/g, ' ')
    .trim()
}
