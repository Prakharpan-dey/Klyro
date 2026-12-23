import { fromBase64, toBase64 } from '../encode/base64'

/** Just enough of the format keys come in to open them and wrap them again. */

export interface DerNode {
  tag: number
  /** the value alone */
  body: Uint8Array
  /** the tag, length and value */
  whole: Uint8Array
}

export function readDer(bytes: Uint8Array): DerNode[] {
  const out: DerNode[] = []
  for (let at = 0; at < bytes.length;) {
    const start = at
    const tag = bytes[at++]
    let size = bytes[at++]
    if (size & 0x80) {
      const more = size & 0x7f
      if (!more || more > 4) throw new Error('This key is damaged')
      size = 0
      for (let i = 0; i < more; i++) size = size * 256 + bytes[at++]
    }
    if (!(at + size <= bytes.length)) throw new Error('This key is cut short')
    out.push({ tag, body: bytes.subarray(at, at + size), whole: bytes.subarray(start, at + size) })
    at += size
  }
  return out
}

export function joinBytes(...parts: ArrayLike<number>[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((sum, { length }) => sum + length, 0))
  let at = 0
  for (const part of parts) {
    out.set(part, at)
    at += part.length
  }
  return out
}

export function writeDer(tag: number, ...parts: ArrayLike<number>[]): Uint8Array {
  const body = joinBytes(...parts)
  const size: number[] = []
  for (let n = body.length; n; n = Math.floor(n / 256)) size.unshift(n % 256)
  const head = body.length < 128 ? [body.length] : [0x80 | size.length, ...size]
  return joinBytes([tag], head, body)
}

export interface Pem {
  label: string
  bytes: Uint8Array
}

export function readPem(text: string): Pem | undefined {
  const found = /-----BEGIN ([A-Z0-9 ]+)-----([\s\S]*?)-----END \1-----/.exec(text)
  if (!found) return undefined
  const [, label, body] = found
  if (/^(Proc-Type|DEK-Info):/m.test(body) || label === 'ENCRYPTED PRIVATE KEY') {
    throw new Error('This key is locked with a password. Unlock it first, then paste it here')
  }
  return { label, bytes: fromBase64(body) }
}

export const writePem = ({ label, bytes }: Pem) =>
  `-----BEGIN ${label}-----\n${toBase64(bytes, { wrap: 64 })}\n-----END ${label}-----\n`

const RSA = [0x06, 0x09, 0x2a, 0x86, 0x48, 0x86, 0xf7, 0x0d, 0x01, 0x01, 0x01]
const rsaKind = () => writeDer(0x30, RSA, [0x05, 0x00])

/** The public key inside any of the wrappings one comes in. */
export function publicKeyBytes({ label, bytes }: Pem): Uint8Array {
  if (label === 'PUBLIC KEY') return bytes
  if (label === 'RSA PUBLIC KEY') {
    return writeDer(0x30, rsaKind(), writeDer(0x03, [0], bytes))
  }
  if (label === 'CERTIFICATE') {
    const [signed] = readDer(readDer(bytes)[0].body)
    const fields = readDer(signed.body)
    // the version in front is optional; the key is the sixth field after it
    const key = fields[fields[0].tag === 0xa0 ? 6 : 5]
    if (key?.tag !== 0x30) throw new Error('There is no key in this certificate')
    return key.whole.slice()
  }
  if (label.includes('PRIVATE')) {
    throw new Error('This is a private key. A signature is checked with the public one')
  }
  throw new Error(`A ${label.toLowerCase()} is not a public key`)
}

/** The private key as PKCS#8, the one form browsers take. */
export function privateKeyBytes({ label, bytes }: Pem): Uint8Array {
  if (label === 'PRIVATE KEY') return bytes
  if (label === 'RSA PRIVATE KEY') {
    return writeDer(0x30, [0x02, 0x01, 0x00], rsaKind(), writeDer(0x04, bytes))
  }
  if (label === 'EC PRIVATE KEY') {
    const curve = readDer(readDer(bytes)[0].body).find(({ tag }) => tag === 0xa0)
    if (!curve) throw new Error('This key does not say which curve it is on')
    const kind = writeDer(0x30, [0x06, 0x07, 0x2a, 0x86, 0x48, 0xce, 0x3d, 0x02, 0x01], curve.body)
    return writeDer(0x30, [0x02, 0x01, 0x00], kind, writeDer(0x04, bytes))
  }
  if (label.includes('PUBLIC') || label === 'CERTIFICATE') {
    throw new Error('This is a public key. Signing needs the private one')
  }
  throw new Error(`A ${label.toLowerCase()} cannot be used here. Save it as PKCS#8 (PEM) first`)
}
