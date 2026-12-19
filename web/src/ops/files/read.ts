/**
 * Reads a Blob a slice at a time.
 *
 * One `arrayBuffer()` on a 1 GB file asks the tab for 1 GB in one go, and the
 * page freezes while it arrives. Slices keep memory flat for the streaming
 * work (MD5, CRC32) and give the event loop a turn between pieces, which is
 * what keeps the progress bar moving.
 */

export const CHUNK = 8 * 1024 * 1024

export function abortError(): DOMException {
  return new DOMException('Stopped', 'AbortError')
}

export async function forEachChunk(
  blob: Blob,
  onChunk: (bytes: Uint8Array, offset: number) => void,
  options: {
    signal?: AbortSignal
    chunkSize?: number
    onProgress?: (fraction: number) => void
  } = {},
): Promise<void> {
  const size = options.chunkSize ?? CHUNK
  for (let offset = 0; offset < blob.size; offset += size) {
    if (options.signal?.aborted) throw abortError()
    const bytes = new Uint8Array(await blob.slice(offset, offset + size).arrayBuffer())
    onChunk(bytes, offset)
    options.onProgress?.(Math.min(1, (offset + bytes.length) / blob.size))
  }
}

/** Copies a blob into `target` at `at`, slice by slice, so there is never a second full copy. */
export async function readInto(
  blob: Blob,
  target: Uint8Array,
  at: number,
  options: { signal?: AbortSignal; onProgress?: (fraction: number) => void } = {},
): Promise<void> {
  await forEachChunk(blob, (bytes, offset) => target.set(bytes, at + offset), options)
}

export function baseName(name: string): string {
  const dot = name.lastIndexOf('.')
  return dot > 0 ? name.slice(0, dot) : name
}

/** "notes.txt" twice becomes "notes.txt", "notes (2).txt"; case is ignored, as Windows does. */
export function dedupeName(name: string, taken: Set<string>): string {
  const key = (n: string) => n.toLowerCase()
  let out = name
  if (taken.has(key(out))) {
    const slash = name.lastIndexOf('/') + 1
    const file = name.slice(slash)
    const dot = file.lastIndexOf('.')
    const stem = name.slice(0, dot > 0 ? slash + dot : name.length)
    const ext = dot > 0 ? file.slice(dot) : ''
    let i = 2
    while (taken.has(key(`${stem} (${i})${ext}`))) i++
    out = `${stem} (${i})${ext}`
  }
  taken.add(key(out))
  return out
}
