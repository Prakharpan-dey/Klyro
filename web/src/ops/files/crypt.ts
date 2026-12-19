import { readInto } from './read'

/**
 * Klyro's encrypted-file container, version 1.
 *
 *   offset  size  field
 *   0       6     magic, ASCII "KLYRO1"
 *   6       1     format version, 1
 *   7       16    PBKDF2 salt, random per file
 *   23      12    AES-GCM nonce, random per file
 *   35      ...   AES-256-GCM ciphertext, ending in its 16-byte tag
 *
 * The key is PBKDF2-HMAC-SHA-256 over the UTF-8 password, 600,000 rounds, 256
 * bits. The 35 header bytes are passed as additional data, so editing any of
 * them fails decryption the same way a flipped ciphertext byte does.
 *
 * The plaintext is the original name and then the file:
 *
 *   2 bytes  name length, big-endian
 *   n bytes  name, UTF-8
 *   rest     the original bytes
 *
 * The name is inside the encryption on purpose: "salary-review.xlsx.klyro"
 * would give away what the file is, so the output is named after it only on
 * this machine, and a renamed .klyro still restores the real name.
 */

export const MAGIC = 'KLYRO1'
export const VERSION = 1
export const ITERATIONS = 600_000
export const HEADER_SIZE = 6 + 1 + 16 + 12
export const TAG_SIZE = 16
export const EXTENSION = '.klyro'

/**
 * WebCrypto encrypts one buffer per call, so the whole file sits in memory
 * twice (plain and sealed). Kept well under what a browser tab will hand out.
 */
export const CRYPT_LIMIT = 1024 ** 3

const MAX_NAME = 0xffff

export class NotKlyroFileError extends Error {
  constructor(name: string) {
    super(`${name} isn't a file this tool encrypted. Only .klyro files made by Klyro open here.`)
  }
}

export class WrongPasswordError extends Error {
  constructor(name: string) {
    super(
      `Wrong password for ${name}, or the file has been changed since it was encrypted. Nothing was decrypted.`,
    )
  }
}

export class TooLargeError extends Error {}

export interface Header {
  version: number
  salt: Uint8Array
  iv: Uint8Array
}

const encoder = new TextEncoder()

export async function deriveKey(password: string, salt: Uint8Array, iterations = ITERATIONS) {
  const material = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, [
    'deriveKey',
  ])
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt: salt as BufferSource, iterations },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  )
}

export function writeHeader(salt: Uint8Array, iv: Uint8Array): Uint8Array {
  const header = new Uint8Array(HEADER_SIZE)
  header.set(encoder.encode(MAGIC), 0)
  header[6] = VERSION
  header.set(salt, 7)
  header.set(iv, 23)
  return header
}

/** True when the bytes start with the container's magic, whatever the version. */
export function hasMagic(bytes: Uint8Array): boolean {
  if (bytes.length < MAGIC.length) return false
  for (let i = 0; i < MAGIC.length; i++) if (bytes[i] !== MAGIC.charCodeAt(i)) return false
  return true
}

/** Reads the 35-byte header. Throws if these are not Klyro bytes. */
export function parseHeader(bytes: Uint8Array, name = 'This file'): Header {
  if (bytes.length < HEADER_SIZE || !hasMagic(bytes)) throw new NotKlyroFileError(name)
  const version = bytes[6]
  if (version !== VERSION) {
    throw new Error(
      `${name} uses container version ${version}, which this copy of Klyro does not know. A newer Klyro will open it.`,
    )
  }
  return { version, salt: bytes.slice(7, 23), iv: bytes.slice(23, 35) }
}

/** Is this blob one of ours? Reads only the first few bytes. */
export async function isKlyroFile(blob: Blob): Promise<boolean> {
  return hasMagic(new Uint8Array(await blob.slice(0, MAGIC.length).arrayBuffer()))
}

interface CryptOptions {
  signal?: AbortSignal
  onProgress?: (fraction: number, label: string) => void
  /** only lowered by tests; files always use ITERATIONS */
  iterations?: number
}

export async function encryptFile(
  file: Blob,
  name: string,
  password: string,
  options: CryptOptions = {},
): Promise<File> {
  if (file.size > CRYPT_LIMIT) {
    throw new TooLargeError(`${name} is over 1 GB, more than this tab can encrypt in one piece.`)
  }
  const nameBytes = encoder.encode(name).slice(0, MAX_NAME)
  const salt = crypto.getRandomValues(new Uint8Array(16))
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const header = writeHeader(salt, iv)

  options.onProgress?.(0, 'Deriving the key')
  const key = await deriveKey(password, salt, options.iterations)

  const plain = new Uint8Array(2 + nameBytes.length + file.size)
  new DataView(plain.buffer).setUint16(0, nameBytes.length)
  plain.set(nameBytes, 2)
  await readInto(file, plain, 2 + nameBytes.length, {
    signal: options.signal,
    onProgress: (f) => options.onProgress?.(0.1 + f * 0.6, 'Reading'),
  })

  options.onProgress?.(0.7, 'Encrypting')
  const sealed = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: iv as BufferSource, additionalData: header as BufferSource },
    key,
    plain,
  )
  options.onProgress?.(1, 'Done')
  return new File([header as BlobPart, sealed], `${name}${EXTENSION}`, {
    type: 'application/octet-stream',
  })
}

export async function decryptFile(
  file: Blob,
  name: string,
  password: string,
  options: CryptOptions = {},
): Promise<File> {
  if (file.size > CRYPT_LIMIT + HEADER_SIZE + TAG_SIZE + 2 + MAX_NAME) {
    throw new TooLargeError(`${name} is over 1 GB, more than this tab can decrypt in one piece.`)
  }
  const head = new Uint8Array(await file.slice(0, HEADER_SIZE).arrayBuffer())
  // a header with nothing sealed behind it is not one of ours either
  if (file.size < HEADER_SIZE + TAG_SIZE + 2) throw new NotKlyroFileError(name)
  const header = parseHeader(head, name)

  options.onProgress?.(0, 'Deriving the key')
  const key = await deriveKey(password, header.salt, options.iterations)
  const bytes = new Uint8Array(file.size)
  bytes.set(head)
  await readInto(file.slice(HEADER_SIZE), bytes, HEADER_SIZE, {
    signal: options.signal,
    onProgress: (f) => options.onProgress?.(0.1 + f * 0.6, 'Reading'),
  })

  options.onProgress?.(0.7, 'Decrypting')
  let plain: Uint8Array
  try {
    plain = new Uint8Array(
      await crypto.subtle.decrypt(
        {
          name: 'AES-GCM',
          iv: header.iv as BufferSource,
          additionalData: bytes.subarray(0, HEADER_SIZE) as BufferSource,
        },
        key,
        bytes.subarray(HEADER_SIZE) as BufferSource,
      ),
    )
  } catch {
    // GCM cannot tell a wrong key from altered bytes, and neither can we
    throw new WrongPasswordError(name)
  }

  const nameLength = new DataView(plain.buffer, plain.byteOffset).getUint16(0)
  const original = new TextDecoder().decode(plain.subarray(2, 2 + nameLength))
  options.onProgress?.(1, 'Done')
  return new File([plain.subarray(2 + nameLength) as BlobPart], safeFileName(original, name))
}

/**
 * The stored name came out of a file someone sent you, so it is cleaned like
 * any other untrusted name: no folders, nothing the file system rejects.
 */
export function safeFileName(stored: string, fallback: string): string {
  const leaf = stored.split(/[/\\]/).pop() ?? ''
  const clean = [...leaf]
    .map((ch) => (ch.charCodeAt(0) < 32 || '<>:"|?*'.includes(ch) ? '_' : ch))
    .join('')
    .replace(/^\.+$/, '')
  if (clean.trim()) return clean
  return fallback.toLowerCase().endsWith(EXTENSION)
    ? fallback.slice(0, -EXTENSION.length)
    : `${fallback}.decrypted`
}

export type Strength = { score: 0 | 1 | 2 | 3; label: string }

/**
 * A rough guess at how long a password would hold up, from its length and the
 * kinds of characters in it. Not a promise: "Password1!" scores well here and
 * is in every cracking list. It is there to nudge, not to certify.
 */
export function passwordStrength(password: string): Strength {
  if (!password) return { score: 0, label: '' }
  let pool = 0
  if (/[a-z]/.test(password)) pool += 26
  if (/[A-Z]/.test(password)) pool += 26
  if (/[0-9]/.test(password)) pool += 10
  if (/[^a-zA-Z0-9]/.test(password)) pool += 33
  // repeats add length but not much else
  const distinct = new Set(password).size
  const bits = Math.min(password.length, distinct * 2) * Math.log2(Math.max(pool, 2))
  if (bits < 40) return { score: 0, label: 'Weak: easy to guess' }
  if (bits < 60) return { score: 1, label: 'Fair: longer would be better' }
  if (bits < 80) return { score: 2, label: 'Good' }
  return { score: 3, label: 'Strong' }
}
