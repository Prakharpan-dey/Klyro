import { Crc32 } from './crc32'
import { abortError, dedupeName } from './read'

/*
 * Making zips goes through JSZip. Reading them does not: JSZip refuses a whole
 * archive when any one entry is encrypted, needs the archive in memory before
 * it says anything, and will inflate whatever size an entry claims. Reading
 * the central directory here costs a few kilobytes, so the listing appears at
 * once, each entry is judged before a byte of it is inflated, and inflation
 * streams through the browser's own DecompressionStream with a hard stop.
 */

export type ZipLevel = 'store' | 'normal' | 'max'

/** JSZip writes no ZIP64, and builds the archive in memory, so the input is capped. */
export const CREATE_LIMIT = 2 * 1024 ** 3

export interface CreateZipResult {
  file: File
  inputSize: number
  count: number
  /** names that had to change to avoid overwriting another file */
  renamed: number
}

export async function createZip(
  files: File[],
  options: {
    level: ZipLevel
    name: string
    signal?: AbortSignal
    onProgress?: (fraction: number, label: string) => void
  },
): Promise<CreateZipResult> {
  const inputSize = files.reduce((n, f) => n + f.size, 0)
  if (inputSize > CREATE_LIMIT) {
    throw new Error(
      'These files add up to more than 2 GB, more than a zip built in a tab can hold.',
    )
  }
  const { default: JSZip } = await import('jszip')
  const zip = new JSZip()
  const taken = new Set<string>()
  let renamed = 0

  for (const [i, file] of files.entries()) {
    if (options.signal?.aborted) throw abortError()
    options.onProgress?.((i / files.length) * 0.3, `Reading ${file.name}`)
    const name = dedupeName(file.name, taken)
    if (name !== file.name) renamed++
    zip.file(name, new Uint8Array(await file.arrayBuffer()), {
      date: new Date(file.lastModified || Date.now()),
    })
  }

  const compression = options.level === 'store' ? 'STORE' : 'DEFLATE'
  const blob = await zip.generateAsync(
    {
      type: 'blob',
      compression,
      compressionOptions: { level: options.level === 'max' ? 9 : 6 },
      mimeType: 'application/zip',
    },
    (meta) => {
      options.onProgress?.(0.3 + (meta.percent / 100) * 0.7, meta.currentFile ?? 'Packing')
    },
  )
  return {
    file: new File([blob], zipFileName(options.name), { type: 'application/zip' }),
    inputSize,
    count: files.length,
    renamed,
  }
}

export function zipFileName(name: string): string {
  const leaf = (name.split(/[/\\]/).pop() ?? '').trim().replace(/\.zip$/i, '')
  return `${leaf || 'archive'}.zip`
}

// ---------------------------------------------------------------- reading

export interface ZipEntry {
  /** the name exactly as stored, shown to the user but never used as a path */
  name: string
  /** a path that is safe to write: no "..", no leading slash, no drive letter */
  safePath: string
  /** the stored name tried to climb out of the folder it is extracted to */
  unsafe: boolean
  dir: boolean
  encrypted: boolean
  method: number
  compressedSize: number
  size: number
  crc: number
  date?: Date
  /** where the entry's local header starts */
  offset: number
}

export interface ZipListing {
  entries: ZipEntry[]
  totalSize: number
  comment: string
}

/** Never inflate past this in total, whatever the archive claims. */
export const EXTRACT_LIMIT = 2 * 1024 ** 3
/**
 * A file over this size that deflated by more than RATIO_LIMIT to one is a
 * bomb, not data: real files that large do not shrink a thousandfold.
 */
export const RATIO_LIMIT = 200
export const RATIO_FLOOR = 100 * 1024 ** 2

export class ZipError extends Error {}

const EOCD = 0x06054b50
const ZIP64_EOCD = 0x06064b50
const ZIP64_LOCATOR = 0x07064b50
const CENTRAL = 0x02014b50
const LOCAL = 0x04034b50

async function bytesAt(blob: Blob, start: number, end: number): Promise<Uint8Array> {
  return new Uint8Array(await blob.slice(start, end).arrayBuffer())
}

/** The pre-UTF-8 zip charset; old Windows archives use it for accented names. */
const CP437_HIGH =
  'ÇüéâäàåçêëèïîìÄÅÉæÆôöòûùÿÖÜ¢£¥₧ƒáíóúñÑªº¿⌐¬½¼¡«»░▒▓│┤╡╢╖╕╣║╗╝╜╛┐└┴┬├─┼╞╟╚╔╩╦╠═╬╧╨╤╥╙╘╒╓╫╪┘┌█▄▌▐▀αßΓπΣσµτΦΘΩδ∞φε∩≡±≥≤⌠⌡÷≈°∙·√ⁿ²■ '

function decodeName(bytes: Uint8Array, utf8: boolean): string {
  if (utf8) return new TextDecoder().decode(bytes)
  // plenty of tools write UTF-8 without setting the flag; trust it when it is valid
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    return Array.from(bytes, (b) => (b < 128 ? String.fromCharCode(b) : CP437_HIGH[b - 128])).join(
      '',
    )
  }
}

function dosDate(date: number, time: number): Date | undefined {
  if (!date) return undefined
  return new Date(
    1980 + (date >> 9),
    ((date >> 5) & 0xf) - 1,
    date & 0x1f,
    time >> 11,
    (time >> 5) & 0x3f,
    (time & 0x1f) * 2,
  )
}

export function isUnsafePath(name: string): boolean {
  const parts = name.split(/[/\\]/)
  return /^[/\\]/.test(name) || /^[a-zA-Z]:/.test(name) || parts.some((p) => p === '..')
}

/** The stored name with everything that could escape the target folder removed. */
export function safePath(name: string): string {
  return name
    .replace(/^[a-zA-Z]:/, '')
    .split(/[/\\]/)
    .filter((p) => p && p !== '.' && p !== '..')
    .map((p) =>
      [...p].map((ch) => (ch.charCodeAt(0) < 32 || '<>:"|?*'.includes(ch) ? '_' : ch)).join(''),
    )
    .join('/')
}

function u64(view: DataView, at: number): number {
  return view.getUint32(at, true) + view.getUint32(at + 4, true) * 2 ** 32
}

/**
 * Lists a zip from its central directory, reading only the tail of the file
 * and the directory itself.
 */
export async function readZip(file: Blob): Promise<ZipListing> {
  const notZip = () => new ZipError('This is not a zip archive, or it is cut short.')
  if (file.size < 22) throw notZip()

  // the end record sits within the last 64 KB + 22 bytes (its comment is at most 64 KB)
  const tailStart = Math.max(0, file.size - (0xffff + 22))
  const tail = await bytesAt(file, tailStart, file.size)
  const tv = new DataView(tail.buffer)
  let eocd = -1
  for (let i = tail.length - 22; i >= 0; i--) {
    if (tv.getUint32(i, true) === EOCD) {
      eocd = i
      break
    }
  }
  if (eocd < 0) throw notZip()

  let count = tv.getUint16(eocd + 10, true)
  let dirSize = tv.getUint32(eocd + 12, true)
  let dirOffset = tv.getUint32(eocd + 16, true)
  const commentLength = tv.getUint16(eocd + 20, true)
  const comment = new TextDecoder().decode(tail.subarray(eocd + 22, eocd + 22 + commentLength))

  // ZIP64: the real numbers live in a second end record the locator points at
  if (count === 0xffff || dirSize === 0xffffffff || dirOffset === 0xffffffff) {
    if (eocd < 20 || tv.getUint32(eocd - 20, true) !== ZIP64_LOCATOR) throw notZip()
    const at = u64(tv, eocd - 20 + 8)
    const z = new DataView((await bytesAt(file, at, at + 56)).buffer)
    if (z.getUint32(0, true) !== ZIP64_EOCD) throw notZip()
    count = u64(z, 32)
    dirSize = u64(z, 40)
    dirOffset = u64(z, 48)
  }
  if (dirOffset + dirSize > file.size) throw notZip()

  const dir = await bytesAt(file, dirOffset, dirOffset + dirSize)
  const dv = new DataView(dir.buffer)
  const entries: ZipEntry[] = []
  let p = 0
  for (let i = 0; i < count; i++) {
    if (p + 46 > dir.length || dv.getUint32(p, true) !== CENTRAL) {
      throw new ZipError('The archive directory is damaged.')
    }
    const flags = dv.getUint16(p + 8, true)
    const method = dv.getUint16(p + 10, true)
    const time = dv.getUint16(p + 12, true)
    const date = dv.getUint16(p + 14, true)
    const crc = dv.getUint32(p + 16, true)
    let compressedSize = dv.getUint32(p + 20, true)
    let size = dv.getUint32(p + 24, true)
    const nameLength = dv.getUint16(p + 28, true)
    const extraLength = dv.getUint16(p + 30, true)
    const commentLen = dv.getUint16(p + 32, true)
    let offset = dv.getUint32(p + 42, true)
    const name = decodeName(dir.subarray(p + 46, p + 46 + nameLength), Boolean(flags & 0x800))

    // ZIP64 extra field: only the values that overflowed are present, in this order
    let e = p + 46 + nameLength
    const extraEnd = e + extraLength
    while (e + 4 <= extraEnd) {
      const id = dv.getUint16(e, true)
      const length = dv.getUint16(e + 2, true)
      if (id === 0x0001) {
        let q = e + 4
        if (size === 0xffffffff) {
          size = u64(dv, q)
          q += 8
        }
        if (compressedSize === 0xffffffff) {
          compressedSize = u64(dv, q)
          q += 8
        }
        if (offset === 0xffffffff) offset = u64(dv, q)
      }
      e += 4 + length
    }

    const isDir = name.endsWith('/') || name.endsWith('\\')
    entries.push({
      name,
      safePath: safePath(name),
      unsafe: isUnsafePath(name),
      dir: isDir,
      encrypted: Boolean(flags & 0x1),
      method,
      compressedSize,
      size,
      crc,
      date: dosDate(date, time),
      offset,
    })
    p = extraEnd + commentLen
  }

  const listing = { entries, totalSize: entries.reduce((n, en) => n + en.size, 0), comment }
  checkArchive(listing, file.size)
  return listing
}

/**
 * Refuses archives built to hurt whoever opens them, before anything is
 * inflated. Sizes in the directory can lie; `extractEntry` enforces them
 * again while it inflates, so a lie here only gets as far as that.
 */
export function checkArchive(listing: Pick<ZipListing, 'entries' | 'totalSize'>, fileSize: number) {
  if (listing.totalSize > EXTRACT_LIMIT) {
    throw new ZipError(
      'This archive claims to unpack to more than 2 GB. Klyro refuses it rather than fill your memory.',
    )
  }
  for (const entry of listing.entries) {
    if (entry.size > RATIO_FLOOR && entry.size / Math.max(1, entry.compressedSize) > RATIO_LIMIT) {
      throw new ZipError(
        `${entry.name} claims to grow more than ${RATIO_LIMIT} times when unpacked. That is how zip bombs work, so Klyro will not open this archive.`,
      )
    }
    if (entry.offset + entry.compressedSize > fileSize) {
      throw new ZipError(`${entry.name} points past the end of the archive. It is damaged.`)
    }
  }
  // entries sharing the same stored bytes is the overlapping-file bomb
  const files = listing.entries
    .filter((en) => !en.dir && en.compressedSize > 0)
    .sort((a, b) => a.offset - b.offset)
  for (let i = 1; i < files.length; i++) {
    if (files[i].offset < files[i - 1].offset + files[i - 1].compressedSize) {
      throw new ZipError(
        'Several entries in this archive share the same stored bytes, a trick used by zip bombs. Klyro will not open it.',
      )
    }
  }
}

/** Inflates one entry, checking its size and checksum as it goes. */
export async function extractEntry(
  file: Blob,
  entry: ZipEntry,
  signal?: AbortSignal,
): Promise<Uint8Array> {
  if (entry.encrypted) {
    throw new ZipError(
      `${entry.name} is password-protected. Klyro cannot open encrypted zip entries.`,
    )
  }
  if (entry.method !== 0 && entry.method !== 8) {
    throw new ZipError(
      `${entry.name} is packed with a method Klyro does not read (${entry.method}). Only stored and deflated entries open here.`,
    )
  }

  const local = new DataView((await bytesAt(file, entry.offset, entry.offset + 30)).buffer)
  if (local.byteLength < 30 || local.getUint32(0, true) !== LOCAL) {
    throw new ZipError(`${entry.name} is damaged: its header is missing.`)
  }
  const start = entry.offset + 30 + local.getUint16(26, true) + local.getUint16(28, true)
  const raw = file.slice(start, start + entry.compressedSize)

  let stream: ReadableStream<Uint8Array> = raw.stream()
  if (entry.method === 8) {
    stream = stream.pipeThrough(
      new DecompressionStream('deflate-raw') as unknown as TransformStream<Uint8Array, Uint8Array>,
    )
  }

  const out = new Uint8Array(entry.size)
  const crc = new Crc32()
  let written = 0
  const reader = stream.getReader()
  try {
    for (;;) {
      if (signal?.aborted) throw abortError()
      const { done, value } = await reader.read()
      if (done) break
      // the stop that makes a lying size harmless
      if (written + value.length > entry.size) {
        throw new ZipError(
          `${entry.name} unpacks to more than the archive says it should. Klyro stopped rather than trust it.`,
        )
      }
      out.set(value, written)
      crc.update(value)
      written += value.length
    }
  } catch (err) {
    await reader.cancel().catch(() => {})
    if (err instanceof ZipError || (err instanceof DOMException && err.name === 'AbortError')) {
      throw err
    }
    throw new ZipError(`${entry.name} is damaged and could not be unpacked.`)
  }
  if (written !== entry.size || crc.value() !== entry.crc) {
    throw new ZipError(`${entry.name} is damaged: its checksum does not match.`)
  }
  return out
}

/** The entry as a File named after the last part of its safe path. */
export async function entryToFile(file: Blob, entry: ZipEntry, signal?: AbortSignal) {
  const bytes = await extractEntry(file, entry, signal)
  const leaf = entry.safePath.split('/').pop() || 'file'
  return new File([bytes as BlobPart], leaf, { lastModified: entry.date?.getTime() })
}

/** Unpacks several entries into a fresh zip, keeping their (safe) folder paths. */
export async function rezipEntries(
  file: Blob,
  entries: ZipEntry[],
  name: string,
  options: { signal?: AbortSignal; onProgress?: (fraction: number, label: string) => void } = {},
): Promise<File> {
  const { default: JSZip } = await import('jszip')
  const zip = new JSZip()
  const taken = new Set<string>()
  const files = entries.filter((en) => !en.dir)
  for (const [i, entry] of files.entries()) {
    options.onProgress?.((i / files.length) * 0.8, entry.name)
    const bytes = await extractEntry(file, entry, options.signal)
    zip.file(dedupeName(entry.safePath || 'file', taken), bytes, { date: entry.date })
  }
  const blob = await zip.generateAsync({
    type: 'blob',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
    mimeType: 'application/zip',
  })
  options.onProgress?.(1, 'Done')
  return new File([blob], zipFileName(name), { type: 'application/zip' })
}
