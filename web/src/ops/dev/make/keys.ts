import { toBase64 } from '../encode/base64'
import { randomBytes } from './chance'
import { joinBytes, readDer, writePem } from './der'

export const KEY_KINDS = [
  { value: 'ed25519', label: 'Ed25519' },
  { value: 'p256', label: 'ECDSA P-256' },
  { value: 'p384', label: 'ECDSA P-384' },
  { value: 'p521', label: 'ECDSA P-521' },
  { value: 'rsa2048', label: 'RSA 2048' },
  { value: 'rsa3072', label: 'RSA 3072' },
  { value: 'rsa4096', label: 'RSA 4096' },
] as const
export type KeyKind = (typeof KEY_KINDS)[number]['value']

const ALGORITHMS: Record<KeyKind, AlgorithmIdentifier | RsaHashedKeyGenParams | EcKeyGenParams> = {
  ed25519: { name: 'Ed25519' },
  p256: { name: 'ECDSA', namedCurve: 'P-256' },
  p384: { name: 'ECDSA', namedCurve: 'P-384' },
  p521: { name: 'ECDSA', namedCurve: 'P-521' },
  rsa2048: rsa(2048),
  rsa3072: rsa(3072),
  rsa4096: rsa(4096),
}

function rsa(modulusLength: number): RsaHashedKeyGenParams {
  return {
    name: 'RSASSA-PKCS1-v1_5',
    modulusLength,
    publicExponent: new Uint8Array([1, 0, 1]),
    hash: 'SHA-256',
  }
}

export interface KeyPair {
  kind: KeyKind
  privatePem: string
  publicPem: string
  privateSsh: string
  publicSsh: string
  /** the way ssh shows a key when it meets it for the first time */
  fingerprint: string
  /** what ssh would call the file */
  sshName: string
}

const utf8 = (text: string) => new TextEncoder().encode(text)
const uint32 = (n: number) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255]
/** Everything in ssh's own format goes after its length. */
const sized = (part: ArrayLike<number>) => joinBytes(uint32(part.length), part)
const text = (value: string) => sized(utf8(value))

/** A positive whole number: no zeros in front, but one when the top bit is set. */
function whole(bytes: Uint8Array): Uint8Array {
  let from = 0
  while (from < bytes.length - 1 && !bytes[from]) from++
  const short = bytes.subarray(from)
  return sized(short[0] & 0x80 ? joinBytes([0], short) : short)
}

/** The numbers of a key, from the two forms the browser writes it in. */
function sshParts(kind: KeyKind, pkcs8: Uint8Array, spki: Uint8Array) {
  const inner = readDer(readDer(readDer(pkcs8)[0].body)[2].body)
  const open = readDer(readDer(spki)[0].body)[1].body.subarray(1)
  if (kind === 'ed25519') {
    const seed = inner[0].body
    return {
      type: 'ssh-ed25519',
      open: [sized(open)],
      secret: [sized(open), sized(joinBytes(seed, open))],
    }
  }
  if (kind.startsWith('p')) {
    const curve = `nistp${kind.slice(1)}`
    const secret = readDer(inner[0].body)[1].body
    return {
      type: `ecdsa-sha2-${curve}`,
      open: [text(curve), sized(open)],
      secret: [text(curve), sized(open), whole(secret)],
    }
  }
  // version, n, e, d, p, q, then three helpers of which ssh keeps the last
  const [, n, e, d, p, q, , , inverse] = readDer(inner[0].body).map(({ body }) => whole(body))
  return { type: 'ssh-rsa', open: [e, n], secret: [n, e, d, inverse, p, q] }
}

export async function makeKeys(kind: KeyKind, comment: string): Promise<KeyPair> {
  let pair: CryptoKeyPair
  try {
    pair = (await crypto.subtle.generateKey(ALGORITHMS[kind], true, [
      'sign',
      'verify',
    ])) as CryptoKeyPair
  } catch (err) {
    throw new Error('This browser cannot make a key of this kind. Try another kind', { cause: err })
  }
  const [pkcs8, spki] = await Promise.all([
    crypto.subtle.exportKey('pkcs8', pair.privateKey).then((b) => new Uint8Array(b)),
    crypto.subtle.exportKey('spki', pair.publicKey).then((b) => new Uint8Array(b)),
  ])
  const { type, open, secret } = sshParts(kind, pkcs8, spki)
  const blob = joinBytes(text(type), ...open)
  const note = comment.replace(/\s+/g, ' ').trim()

  // twice the same number, by which ssh knows it opened a locked key properly
  const check = randomBytes(4)
  let inside = joinBytes(check, check, text(type), ...secret, text(note))
  const short = (8 - (inside.length % 8)) % 8
  inside = joinBytes(
    inside,
    Array.from({ length: short }, (_, i) => i + 1),
  )
  const privateSsh = joinBytes(
    utf8('openssh-key-v1\0'),
    text('none'),
    text('none'),
    sized([]),
    uint32(1),
    sized(blob),
    sized(inside),
  )
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', blob as BufferSource))
  return {
    kind,
    privatePem: writePem({ label: 'PRIVATE KEY', bytes: pkcs8 }),
    publicPem: writePem({ label: 'PUBLIC KEY', bytes: spki }),
    privateSsh: writePem({ label: 'OPENSSH PRIVATE KEY', bytes: privateSsh }),
    publicSsh: `${type} ${toBase64(blob)}${note ? ` ${note}` : ''}\n`,
    fingerprint: `SHA256:${toBase64(digest).replace(/=+$/, '')}`,
    sshName: kind === 'ed25519' ? 'id_ed25519' : kind.startsWith('p') ? 'id_ecdsa' : 'id_rsa',
  }
}
