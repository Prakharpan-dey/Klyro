import type { Made } from '../made'

/** The files whose first bytes give them away, for naming what was decoded. */
const KINDS: [ending: string, type: string, start: number[], at?: number][] = [
  ['.png', 'image/png', [0x89, 0x50, 0x4e, 0x47]],
  ['.jpg', 'image/jpeg', [0xff, 0xd8, 0xff]],
  ['.gif', 'image/gif', [0x47, 0x49, 0x46, 0x38]],
  ['.webp', 'image/webp', [0x57, 0x45, 0x42, 0x50], 8],
  ['.pdf', 'application/pdf', [0x25, 0x50, 0x44, 0x46]],
  ['.zip', 'application/zip', [0x50, 0x4b, 0x03, 0x04]],
  ['.gz', 'application/gzip', [0x1f, 0x8b]],
  ['.mp3', 'audio/mpeg', [0x49, 0x44, 0x33]],
  ['.mp4', 'video/mp4', [0x66, 0x74, 0x79, 0x70], 4],
  ['.woff2', 'font/woff2', [0x77, 0x4f, 0x46, 0x32]],
]

/** Bytes as text when they are text, or else as a file of the kind they look like. */
export function readable(bytes: Uint8Array): Pick<Made, 'text' | 'bytes' | 'ending' | 'type'> {
  const kind = KINDS.find(([, , start, at = 0]) => start.every((b, i) => bytes[at + i] === b))
  // "Convert WEBP to PNG" has the same letters in the same place; a PDF can be all text
  if (kind?.[0] !== '.pdf') {
    try {
      const text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes)
      // oxlint-disable-next-line no-control-regex -- what text never has in it
      if (!/[\0-\x08\x0e-\x1a]/.test(text))
        return { text, ending: '-decoded.txt', type: 'text/plain' }
    } catch {
      // not UTF-8, so not text anyone could read here
    }
  }
  const [ending, type] = kind ?? ['.bin', 'application/octet-stream']
  return { text: '', bytes, ending: `-decoded${ending}`, type }
}
