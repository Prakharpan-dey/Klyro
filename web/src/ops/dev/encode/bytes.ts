import { placeOf } from '../../data/json/parse'
import { mistake } from '../made'

export type ByteStyle = 'binary' | 'octal' | 'decimal' | 'hex' | 'base32'

export const BYTE_STYLES: Record<
  Exclude<ByteStyle, 'base32'>,
  { base: number; width: number; digits: RegExp; name: string }
> = {
  binary: { base: 2, width: 8, digits: /^[01]+$/, name: 'binary' },
  octal: { base: 8, width: 3, digits: /^[0-7]+$/, name: 'octal' },
  decimal: { base: 10, width: 3, digits: /^\d+$/, name: 'decimal' },
  hex: { base: 16, width: 2, digits: /^[\da-f]+$/i, name: 'hex' },
}

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'

export function toBase32(bytes: Uint8Array): string {
  let out = ''
  let held = 0
  let bits = 0
  for (const byte of bytes) {
    held = (held << 8) | byte
    bits += 8
    while (bits >= 5) {
      bits -= 5
      out += ALPHABET[(held >> bits) & 31]
    }
    held &= (1 << bits) - 1
  }
  if (bits) out += ALPHABET[(held << (5 - bits)) & 31]
  return out.padEnd(Math.ceil(out.length / 8) * 8, '=')
}

/** Small letters, spaces, dashes and missing padding are all fine: secrets get copied by hand. */
export function fromBase32(text: string): Uint8Array {
  const letters = text.replace(/[\s=-]+/g, '').toUpperCase()
  const wrong = /[^A-Z2-7]/.exec(letters)
  if (wrong) {
    const { line, column } = placeOf(text, text.toUpperCase().indexOf(wrong[0]))
    throw mistake(`"${wrong[0]}" is not part of Base32, which is A to Z and 2 to 7`, line, column)
  }
  if ([1, 3, 6].includes(letters.length % 8)) {
    throw new Error('This Base32 is cut short: letters are missing at the end')
  }
  const out = new Uint8Array(Math.floor((letters.length * 5) / 8))
  let held = 0
  let bits = 0
  let at = 0
  for (const letter of letters) {
    held = ((held << 5) | ALPHABET.indexOf(letter)) & 0xfff
    bits += 5
    if (bits >= 8) {
      bits -= 8
      out[at++] = (held >> bits) & 255
    }
  }
  return out
}

export interface ByteOptions {
  style: ByteStyle
  between: ' ' | '' | ', ' | '\n'
}

export function toBytesText(bytes: Uint8Array, { style, between }: ByteOptions): string {
  if (style === 'base32') return toBase32(bytes)
  const { base, width } = BYTE_STYLES[style]
  const pad = style === 'decimal' && between ? 0 : width
  return Array.from(bytes, (b) => b.toString(base).padStart(pad, '0')).join(between)
}

/** Numbers with anything sensible between them, or one unbroken run of full-width ones. */
export function fromBytesText(text: string, style: ByteStyle): Uint8Array {
  if (style === 'base32') return fromBase32(text)
  const { base, width, digits, name } = BYTE_STYLES[style]
  const out: number[] = []
  for (const found of text.matchAll(/[^\s,;:|[\](){}]+/g)) {
    const fail = (why: string) => {
      const { line, column } = placeOf(text, found.index)
      const shown = found[0].length > 20 ? `${found[0].slice(0, 20)}…` : found[0]
      return mistake(`"${shown}" ${why}`, line, column)
    }
    let run = found[0].replace(/^(?:0b(?=[01]{8}$)|0o)/i, '')
    // 0x48, \x48 and #48 all come out of code, with or without a gap between them
    if (style === 'hex') run = run.replace(/0x|\\x|^#/gi, '')
    if (!digits.test(run)) throw fail(`is not ${name}`)
    const single = run.length <= width
    if (!single && run.length % width) {
      throw fail(`does not divide into groups of ${width} ${name} digits`)
    }
    for (let i = 0; i < run.length; i += width) {
      const value = parseInt(run.slice(i, i + width), base)
      if (value > 255) throw fail('is more than one byte can hold, which is 255')
      out.push(value)
    }
  }
  return Uint8Array.from(out)
}
