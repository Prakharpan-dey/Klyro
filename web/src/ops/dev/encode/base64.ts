import { placeOf } from '../../data/json/parse'
import { mistake } from '../made'

export interface Base64Options {
  /** - and _ in place of + and /, and no = at the end */
  urlSafe: boolean
  /** break lines after this many letters; 0 for one long line */
  wrap: number
}

/** btoa wants a string of bytes, and building one for a large file at once overflows the stack. */
const STEP = 0x8000 - (0x8000 % 3)

export function toBase64(bytes: Uint8Array, options: Partial<Base64Options> = {}): string {
  let out = ''
  for (let i = 0; i < bytes.length; i += STEP) {
    out += btoa(String.fromCharCode(...bytes.subarray(i, i + STEP)))
  }
  if (options.urlSafe) out = out.replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '')
  if (!options.wrap) return out
  return out.match(new RegExp(`.{1,${options.wrap}}`, 'g'))?.join('\n') ?? ''
}

/** Either alphabet, with or without padding, line breaks or a data: address in front. */
export function fromBase64(text: string): Uint8Array {
  const lead = /^\s*data:[^,]*;base64,/i.exec(text)?.[0].length ?? 0
  const body = text.slice(lead)
  const wrong = /[^A-Za-z0-9+/_=\s-]/.exec(body) ?? /=(?=\s*[^=\s])/.exec(body)
  if (wrong) {
    const { line, column } = placeOf(text, lead + wrong.index)
    const what =
      wrong[0] === '=' ? '= can only come at the end' : `"${wrong[0]}" is not part of Base64`
    throw mistake(what, line, column)
  }
  const letters = body
    .replace(/[\s=]+/g, '')
    .replaceAll('-', '+')
    .replaceAll('_', '/')
  if (letters.length % 4 === 1) {
    throw new Error('This Base64 is cut short: one letter is left over at the end')
  }
  const out = new Uint8Array(Math.floor((letters.length * 3) / 4))
  const step = 0x8000
  for (let i = 0, at = 0; i < letters.length; i += step) {
    const part = atob(letters.slice(i, i + step))
    for (let j = 0; j < part.length; j++) out[at++] = part.charCodeAt(j)
  }
  return out
}
