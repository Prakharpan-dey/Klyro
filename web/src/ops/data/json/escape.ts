import { JsonError, placeOf } from './parse'

export interface EscapeOptions {
  /** the double quotes at both ends */
  quotes: boolean
  /** write everything outside plain ASCII as \uXXXX */
  ascii: boolean
}

export function escapeText(text: string, { quotes, ascii }: EscapeOptions): string {
  let made = JSON.stringify(text)
  if (ascii) {
    made = made.replace(
      /[\u007f-\uffff]/g,
      (char) => `\\u${char.charCodeAt(0).toString(16).padStart(4, '0')}`,
    )
  }
  return quotes ? made : made.slice(1, -1)
}

const PLAIN: Record<string, string> = {
  '"': '"',
  "'": "'",
  '\\': '\\',
  '/': '/',
  b: '\b',
  f: '\f',
  n: '\n',
  r: '\r',
  t: '\t',
}

/**
 * Turns an escaped string back into text, with or without its outer quotes.
 * Real line breaks and bare quotes are let through: what people paste has often
 * been through a log or an editor already.
 */
export function unescapeText(text: string): string {
  const trimmed = text.trim()
  // quotes around all of it, and not "yes" or "no"
  const quoted = /^"(?:[^"\\]|\\[^])*"$/.test(trimmed)
  // positions are given in the text as it was pasted
  const from = quoted ? text.indexOf('"') + 1 : 0
  const inner = quoted ? trimmed.slice(1, -1) : text

  return inner.replace(/\\(u([\da-fA-F]{4})|[^]|$)/g, (whole, mark: string, hex, at: number) => {
    if (hex) return String.fromCharCode(parseInt(hex, 16))
    const plain = PLAIN[mark]
    if (plain !== undefined) return plain
    const problem =
      mark === 'u'
        ? '\\u must be followed by four hex digits'
        : mark
          ? `${whole} is not an escape JSON knows`
          : 'The text ends in the middle of an escape'
    throw new JsonError(problem, placeOf(text, from + at))
  })
}
