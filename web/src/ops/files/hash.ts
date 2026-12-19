import { Crc32 } from './crc32'
import { Md5, toHex } from './md5'
import { forEachChunk } from './read'

export type HashName = 'md5' | 'sha1' | 'sha256' | 'sha384' | 'sha512' | 'crc32'

export const HASHES: { id: HashName; label: string; subtle?: string }[] = [
  { id: 'md5', label: 'MD5' },
  { id: 'sha1', label: 'SHA-1', subtle: 'SHA-1' },
  { id: 'sha256', label: 'SHA-256', subtle: 'SHA-256' },
  { id: 'sha384', label: 'SHA-384', subtle: 'SHA-384' },
  { id: 'sha512', label: 'SHA-512', subtle: 'SHA-512' },
  { id: 'crc32', label: 'CRC32' },
]

/**
 * WebCrypto digests a whole buffer in one call, with no way to feed it pieces,
 * so the SHA family needs the file in memory. Past this size they are skipped
 * rather than risking the tab; MD5 and CRC32 stream and have no limit.
 */
export const SHA_LIMIT = 2 * 1024 ** 3

export interface FileHashes {
  name: string
  size: number
  hashes: Partial<Record<HashName, string>>
  /** set when the SHA family was skipped for size */
  shaSkipped?: boolean
}

export async function hashFile(
  file: Blob & { name?: string },
  options: { signal?: AbortSignal; onProgress?: (fraction: number) => void } = {},
): Promise<FileHashes> {
  const md5 = new Md5()
  const crc = new Crc32()
  const withSha = file.size <= SHA_LIMIT
  // one buffer filled as the slices arrive, so the file is read only once
  const whole = withSha ? new Uint8Array(file.size) : undefined

  await forEachChunk(
    file,
    (bytes, offset) => {
      md5.update(bytes)
      crc.update(bytes)
      whole?.set(bytes, offset)
    },
    // the SHA pass after this is quick by comparison; leave it a sliver
    { signal: options.signal, onProgress: (f) => options.onProgress?.(f * 0.9) },
  )

  const hashes: FileHashes['hashes'] = { md5: md5.hex(), crc32: crc.hex() }
  if (whole) {
    const digests = await Promise.all(
      HASHES.filter((h) => h.subtle).map(async (h) => {
        const digest = await crypto.subtle.digest(h.subtle!, whole)
        return [h.id, toHex(new Uint8Array(digest))] as const
      }),
    )
    for (const [id, hex] of digests) hashes[id] = hex
  }
  options.onProgress?.(1)
  return { name: file.name ?? 'file', size: file.size, hashes, shaSkipped: !withSha }
}

/** Lowercase hex with spaces, colons and dashes gone, the way hashes get pasted. */
export function normalizeHash(text: string): string {
  return text.replace(/[\s:-]/g, '').toLowerCase()
}

export interface HashMatch {
  file: string
  algorithm: string
}

/**
 * Which of the computed hashes, if any, equal the pasted one. An empty list is
 * a definite no-match; the caller decides how loudly to say so.
 */
export function findMatches(pasted: string, results: FileHashes[]): HashMatch[] {
  const wanted = normalizeHash(pasted)
  if (!wanted) return []
  const matches: HashMatch[] = []
  for (const result of results) {
    for (const h of HASHES) {
      if (result.hashes[h.id] === wanted) matches.push({ file: result.name, algorithm: h.label })
    }
  }
  return matches
}

/** Guesses the algorithm from the length alone, for the "this looks like" hint. */
export function guessAlgorithm(pasted: string): string | undefined {
  const hex = normalizeHash(pasted)
  if (!/^[0-9a-f]+$/.test(hex)) return undefined
  return { 8: 'CRC32', 32: 'MD5', 40: 'SHA-1', 64: 'SHA-256', 96: 'SHA-384', 128: 'SHA-512' }[
    hex.length
  ]
}

/** A plain-text report in the same layout as `sha256sum`, one block per algorithm. */
export function hashReport(results: FileHashes[]): string {
  const blocks = HASHES.map((h) => {
    const lines = results.filter((r) => r.hashes[h.id]).map((r) => `${r.hashes[h.id]}  ${r.name}`)
    return lines.length ? `# ${h.label}\n${lines.join('\n')}` : ''
  }).filter(Boolean)
  return `${blocks.join('\n\n')}\n`
}
