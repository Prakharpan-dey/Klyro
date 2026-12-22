/**
 * Images as base64 text and back.
 *
 * Encoding is the easy half. Decoding takes whatever someone pastes: a full
 * data URI, bare base64 with line breaks, a CSS url(...) or an <img src>
 * copied with its quotes, URL-safe base64, or a plain-text SVG data URI.
 * The real type is read from the first bytes, not trusted from the prefix.
 */

export class Base64Error extends Error {}

/** Above this, inlining an image costs more than the request it saves. */
export const INLINE_WARN_BYTES = 100 * 1024

/* ------------------------------------------------------------ encode */

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = ''
  // String.fromCharCode takes arguments, so feed it in slices the stack can hold
  const step = 0x8000
  for (let i = 0; i < bytes.length; i += step) {
    binary += String.fromCharCode(...bytes.subarray(i, i + step))
  }
  return btoa(binary)
}

export function dataUri(mime: string, base64: string): string {
  return `data:${mime};base64,${base64}`
}

export type EncodeFormat = 'uri' | 'base64' | 'css' | 'html'

export function encodeSnippet(
  format: EncodeFormat,
  mime: string,
  base64: string,
  alt = '',
): string {
  const uri = dataUri(mime, base64)
  switch (format) {
    case 'base64':
      return base64
    case 'css':
      return `background-image: url("${uri}");`
    case 'html':
      return `<img src="${uri}" alt="${alt.replace(/"/g, '&quot;')}">`
    default:
      return uri
  }
}

/** Base64 grows data by a third, plus padding. */
export function encodedLength(bytes: number): number {
  return Math.ceil(bytes / 3) * 4
}

/* ------------------------------------------------------------ sniff */

export interface ImageType {
  mime: string
  ext: string
  label: string
}

const startsWith = (b: Uint8Array, sig: number[], at = 0) =>
  b.length >= at + sig.length && sig.every((v, i) => b[at + i] === v)

const ascii = (b: Uint8Array, from: number, to: number) =>
  String.fromCharCode(...b.subarray(from, Math.min(to, b.length)))

/** The image format, read from the file's own first bytes; null if it is none Klyro knows. */
export function sniffImageType(b: Uint8Array): ImageType | null {
  if (startsWith(b, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
    return { mime: 'image/png', ext: 'png', label: 'PNG' }
  if (startsWith(b, [0xff, 0xd8, 0xff])) return { mime: 'image/jpeg', ext: 'jpg', label: 'JPEG' }
  if (ascii(b, 0, 6) === 'GIF87a' || ascii(b, 0, 6) === 'GIF89a')
    return { mime: 'image/gif', ext: 'gif', label: 'GIF' }
  if (ascii(b, 0, 4) === 'RIFF' && ascii(b, 8, 12) === 'WEBP')
    return { mime: 'image/webp', ext: 'webp', label: 'WebP' }
  if (ascii(b, 0, 2) === 'BM' && b.length > 14)
    return { mime: 'image/bmp', ext: 'bmp', label: 'BMP' }
  if (startsWith(b, [0, 0, 1, 0]) && b.length > 6 && b[4] + b[5] > 0)
    return { mime: 'image/x-icon', ext: 'ico', label: 'ICO' }
  if (startsWith(b, [0x49, 0x49, 0x2a, 0]) || startsWith(b, [0x4d, 0x4d, 0, 0x2a]))
    return { mime: 'image/tiff', ext: 'tiff', label: 'TIFF' }
  if (ascii(b, 4, 8) === 'ftyp') {
    const brand = ascii(b, 8, 12)
    if (brand === 'avif' || brand === 'avis')
      return { mime: 'image/avif', ext: 'avif', label: 'AVIF' }
    if (['heic', 'heix', 'heim', 'heis', 'mif1', 'msf1'].includes(brand))
      return { mime: 'image/heic', ext: 'heic', label: 'HEIC' }
  }
  // SVG is text: allow a BOM, an XML declaration, comments and a doctype first
  const head = new TextDecoder().decode(b.subarray(0, 1024)).replace(/^\uFEFF/, '')
  if (
    /^\s*(<\?xml[^>]*>\s*)?(<!--[\s\S]*?-->\s*)*(<!DOCTYPE[^>]*>\s*)?(<!--[\s\S]*?-->\s*)*<svg[\s>]/i.test(
      head,
    )
  )
    return { mime: 'image/svg+xml', ext: 'svg', label: 'SVG' }
  return null
}

/* ------------------------------------------------------------ checks */

/** Trailing zero bytes are padding some tools add; they do not make a file longer. */
function trimZeros(b: Uint8Array): Uint8Array {
  let end = b.length
  while (end > 0 && b[end - 1] === 0) end--
  return b.subarray(0, end)
}

const IEND = [0x49, 0x45, 0x4e, 0x44]

/**
 * Whether the file reaches its own end marker. Base64 cut off part way still
 * decodes, to the first part of a picture, and the formats below say plainly
 * where they finish. Formats without a clear end are taken as they are.
 */
export function isComplete(b: Uint8Array, type: ImageType): boolean {
  if (type.mime === 'image/png') {
    // IEND, then its 4-byte CRC; allow trailing bytes after it
    for (let i = b.length - 8; i >= 8; i--) {
      if (IEND.every((v, j) => b[i + j] === v)) return true
    }
    return false
  }
  if (type.mime === 'image/jpeg') {
    const t = trimZeros(b)
    return t.length >= 4 && t[t.length - 2] === 0xff && t[t.length - 1] === 0xd9
  }
  if (type.mime === 'image/gif') {
    const t = trimZeros(b)
    return t.at(-1) === 0x3b
  }
  if (type.mime === 'image/webp') {
    // RIFF says how long it is
    if (b.length < 12) return false
    const size = b[4] | (b[5] << 8) | (b[6] << 16) | (b[7] << 24)
    return b.length >= 8 + (size >>> 0)
  }
  if (type.mime === 'image/bmp') {
    if (b.length < 6) return false
    const size = (b[2] | (b[3] << 8) | (b[4] << 16) | (b[5] << 24)) >>> 0
    return b.length >= size
  }
  if (type.mime === 'image/svg+xml') {
    return /(<\/svg\s*>|\/>)\s*$/i.test(
      new TextDecoder().decode(b.subarray(Math.max(0, b.length - 256))),
    )
  }
  return true
}

/* ------------------------------------------------------------ encode type */

/** Names browsers and systems use interchangeably for one format. */
const SAME: Record<string, string> = {
  'image/jpg': 'image/jpeg',
  'image/pjpeg': 'image/jpeg',
  'image/vnd.microsoft.icon': 'image/x-icon',
  'image/heif': 'image/heic',
}
const canonical = (mime: string) => SAME[mime.toLowerCase()] ?? mime.toLowerCase()

export interface EncodeType {
  /** the type the data URI is written with */
  mime: string
  /** set when the bytes are not a picture, or not the picture the file claims */
  warning?: string
}

/** The data URI type comes from the bytes; the file's own label is only a fallback. */
export function encodeType(bytes: Uint8Array, label: string, name: string): EncodeType {
  const sniffed = sniffImageType(bytes)
  if (!sniffed) {
    return {
      mime: label || 'application/octet-stream',
      warning: `${name} does not look like a picture: its first bytes are not any image format Klyro knows. The text below is written as ${label || 'application/octet-stream'}, but a browser will probably not show it.`,
    }
  }
  if (label && canonical(label) !== sniffed.mime) {
    return {
      mime: sniffed.mime,
      warning: `${name} is labelled ${label}, but the bytes are ${sniffed.label}. The data URI says ${sniffed.mime}, which is what it really is.`,
    }
  }
  return { mime: sniffed.mime }
}

/* ------------------------------------------------------------ decode */

export interface ParsedInput {
  bytes: Uint8Array
  /** the type a data URI claimed, if it had one */
  declared?: string
}

/** Peel off what tends to come along when a data URI is copied out of code. */
function unwrap(text: string): string {
  let s = text.trim()
  // background-image: url("…");  or  src="…"
  const url = /url\(\s*(['"]?)([\s\S]*?)\1\s*\)/i.exec(s)
  if (url) s = url[2]
  else {
    const src = /src\s*=\s*(['"])([\s\S]*?)\1/i.exec(s)
    if (src) s = src[2]
  }
  s = s.trim()
  if (s.length >= 2 && (s[0] === '"' || s[0] === "'") && s.at(-1) === s[0]) s = s.slice(1, -1)
  return s.trim()
}

export function base64ToBytes(text: string): Uint8Array {
  let s = text.replace(/\s+/g, '').replace(/-/g, '+').replace(/_/g, '/')
  // %3D is what an = turns into when the text went through a URL
  s = s.replace(/%3D/gi, '=')
  if (!s) throw new Base64Error('There is nothing to decode yet.')
  const bad = /[^A-Za-z0-9+/=]/.exec(s)
  if (bad) {
    throw new Base64Error(
      `"${bad[0]}" is not a base64 character. Base64 only uses letters, digits, + and /, with = at the end.`,
    )
  }
  if (/=[^=]/.test(s) || /={3,}$/.test(s)) {
    throw new Base64Error('The = padding can only come at the very end, at most twice.')
  }
  const body = s.replace(/=+$/, '')
  if (body.length % 4 === 1) {
    throw new Base64Error(
      'The text stops one character into a group. Part of it is probably missing.',
    )
  }
  const padded = body + '='.repeat((4 - (body.length % 4)) % 4)
  const binary = atob(padded)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  return bytes
}

export function parseBase64Input(text: string): ParsedInput {
  const s = unwrap(text)
  if (!s) throw new Base64Error('There is nothing to decode yet.')

  const data = /^data:([^,]*),([\s\S]*)$/i.exec(s)
  if (!data) return { bytes: base64ToBytes(s) }

  const params = data[1].split(';').map((p) => p.trim())
  const declared = params[0]?.toLowerCase() || undefined
  const isBase64 = params.slice(1).some((p) => p.toLowerCase() === 'base64')
  if (isBase64) return { bytes: base64ToBytes(data[2]), declared }

  // a plain-text data URI, which SVG often is: data:image/svg+xml,%3Csvg…
  let decoded: string
  try {
    decoded = decodeURIComponent(data[2])
  } catch {
    throw new Base64Error('This data URI has a broken %-escape in it.')
  }
  return { bytes: new TextEncoder().encode(decoded), declared }
}

export interface DecodedImage {
  bytes: Uint8Array
  type: ImageType
  /** set when the data URI said one type and the bytes are another */
  mismatch?: string
}

export function decodeImageText(text: string): DecodedImage {
  const { bytes, declared } = parseBase64Input(text)
  if (!bytes.length) throw new Base64Error('That decodes to nothing at all.')
  const type = sniffImageType(bytes)
  if (!type) {
    throw new Base64Error(
      `That decodes to ${bytes.length.toLocaleString('en')} bytes, but they are not a PNG, JPEG, GIF, WebP, AVIF, HEIC, BMP, ICO, TIFF or SVG image.`,
    )
  }
  if (!isComplete(bytes, type)) {
    throw new Base64Error(
      'This picture is cut short: the text was probably copied incompletely. Copy all of it, to the last character, and paste again.',
    )
  }
  const mismatch =
    declared && declared !== type.mime && !(declared === 'image/jpg' && type.mime === 'image/jpeg')
      ? `The data URI says ${declared}, but the bytes are ${type.label}. Saved as .${type.ext}.`
      : undefined
  return { bytes, type, mismatch }
}
