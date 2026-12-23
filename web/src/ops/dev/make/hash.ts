import { fromBase64, toBase64 } from '../encode/base64'
import { fromBytesText } from '../encode/bytes'
import { hashFile, HASHES, type HashName } from '../../files/hash'

export type KeyForm = 'text' | 'hex' | 'base64'

export interface TextHash {
  id: HashName
  label: string
  hex: string
  base64: string
  note?: string
}

const BROKEN = 'Fine for spotting a damaged file, not for passwords or signatures'

function both(hex: string) {
  const bytes = Uint8Array.from(hex.match(/../g) ?? [], (pair) => parseInt(pair, 16))
  return { hex, base64: toBase64(bytes) }
}

export async function hashText(text: string): Promise<TextHash[]> {
  const { hashes } = await hashFile(new Blob([text]))
  return HASHES.map(({ id, label }) => ({
    id,
    label,
    ...both(hashes[id]!),
    note:
      id === 'md5' || id === 'sha1'
        ? BROKEN
        : id === 'crc32'
          ? 'A checksum, not a hash'
          : undefined,
  }))
}

/** The same with a key, which proves who made it as well as what it was made of. */
export async function hmacText(text: string, key: string, form: KeyForm): Promise<TextHash[]> {
  const bytes =
    form === 'text'
      ? new TextEncoder().encode(key)
      : form === 'hex'
        ? fromBytesText(key, 'hex')
        : fromBase64(key)
  // browsers refuse an empty key; a zero byte is padded to exactly the same thing
  const raw = bytes.length ? bytes : new Uint8Array(1)
  return Promise.all(
    HASHES.filter(({ subtle }) => subtle).map(async ({ id, label, subtle }) => {
      const opened = await crypto.subtle.importKey(
        'raw',
        raw as BufferSource,
        { name: 'HMAC', hash: subtle! },
        false,
        ['sign'],
      )
      const made = new Uint8Array(
        await crypto.subtle.sign('HMAC', opened, new TextEncoder().encode(text)),
      )
      const hex = Array.from(made, (b) => b.toString(16).padStart(2, '0')).join('')
      return { id, label: `HMAC ${label}`, hex, base64: toBase64(made) }
    }),
  )
}

/**
 * Which of these a pasted hash is. They come with a name in front (sha256=…),
 * a file name behind, as sha256sum writes them, and Base64 of either kind.
 */
export function findHash(pasted: string, hashes: TextHash[]): TextHash | undefined {
  const text = pasted.trim()
  const plain = (base64: string) =>
    base64.replaceAll('-', '+').replaceAll('_', '/').replace(/=+$/, '')
  const spaced = text.replace(/[\s:]/g, '').toLowerCase()
  const runs: string[] = text.toLowerCase().match(/[\da-f]+/g) ?? []
  const base64s = [text.replace(/^(?:sha-?\d+|md5|v\d)\s*[=:-]\s*/i, ''), text.split(/\s+/)[0]].map(
    plain,
  )
  return hashes.find(
    ({ hex, base64 }) => hex === spaced || runs.includes(hex) || base64s.includes(plain(base64)),
  )
}
