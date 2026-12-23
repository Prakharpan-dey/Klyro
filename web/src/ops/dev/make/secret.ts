import { toBase64 } from '../encode/base64'
import { pickFrom, randomBytes } from './chance'

export const ALPHABETS = {
  letters: 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789',
  small: 'abcdefghijklmnopqrstuvwxyz0123456789',
  clear: 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789',
}

export type SecretKind = 'hex' | 'base64' | 'base64url' | keyof typeof ALPHABETS | 'own'

export interface SecretOptions {
  kind: SecretKind
  /** bytes for hex and Base64, characters for the rest */
  size: number
  own: string
  prefix: string
  count: number
}

/** Each character once, or some would come up more often than others. */
const alphabetOf = ({ kind, own }: SecretOptions) =>
  kind === 'own' ? [...new Set(own.replace(/\s/g, ''))] : [...ALPHABETS[kind as 'letters']]

export const countsBytes = (kind: SecretKind) =>
  kind === 'hex' || kind === 'base64' || kind === 'base64url'

export function makeSecrets(options: SecretOptions): string[] {
  const { kind, size, prefix, count } = options
  const letters = countsBytes(kind) ? [] : alphabetOf(options)
  if (!countsBytes(kind) && letters.length < 2) {
    throw new Error('Your own alphabet needs at least two different characters')
  }
  return Array.from({ length: count }, () => {
    let made: string
    if (kind === 'hex') {
      made = Array.from(randomBytes(size), (b) => b.toString(16).padStart(2, '0')).join('')
    } else if (kind === 'base64' || kind === 'base64url') {
      made = toBase64(randomBytes(size), { urlSafe: kind === 'base64url' })
    } else made = Array.from({ length: size }, () => pickFrom(letters)).join('')
    return prefix + made
  })
}

export function secretBits(options: SecretOptions): number {
  if (countsBytes(options.kind)) return options.size * 8
  return options.size * Math.log2(Math.max(1, alphabetOf(options).length))
}
