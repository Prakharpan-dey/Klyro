import type { PathFile } from '@/lib/dropped'
import { Md5, toHex } from './md5'
import { abortError, forEachChunk } from './read'

const PIECE = 1024 * 1024

/** Where two files first differ; undefined when they are the same to the last byte. */
export async function firstDifference(
  one: Blob,
  other: Blob,
  options: { signal?: AbortSignal; onBytes?: (count: number) => void; piece?: number } = {},
): Promise<number | undefined> {
  const piece = options.piece ?? PIECE
  const both = Math.min(one.size, other.size)
  for (let from = 0; from < both; from += piece) {
    if (options.signal?.aborted) throw abortError()
    const to = Math.min(both, from + piece)
    const [a, b] = await Promise.all(
      [one, other].map(async (file) => new Uint8Array(await file.slice(from, to).arrayBuffer())),
    )
    for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return from + i
    options.onBytes?.(to - from)
  }
  return one.size === other.size ? undefined : both
}

const EDGE = 4096
/** A look at both ends. Files that differ here need not be compared at all. */
async function edges(file: Blob): Promise<string> {
  const hash = new Md5()
  hash.update(new Uint8Array(await file.slice(0, EDGE).arrayBuffer()))
  if (file.size > EDGE) hash.update(new Uint8Array(await file.slice(-EDGE).arrayBuffer()))
  return `${file.size} ${toHex(hash.digest())}`
}

const FEW = 4
async function wholeSum(file: Blob, signal?: AbortSignal): Promise<string> {
  const hash = new Md5()
  await forEachChunk(file, (bytes) => hash.update(bytes), { signal })
  return toHex(hash.digest())
}

/** Files under the name of what `key` says of them, some of them at once. */
async function groupBy(
  files: PathFile[],
  key: (file: PathFile) => Promise<string>,
  onEach: () => void,
  signal?: AbortSignal,
) {
  const out = new Map<string, PathFile[]>()
  for (let i = 0; i < files.length; i += 32) {
    if (signal?.aborted) throw abortError()
    const some = files.slice(i, i + 32)
    const keys = await Promise.all(some.map(key))
    keys.forEach((name, k) => {
      const list = out.get(name)
      if (list) list.push(some[k])
      else out.set(name, [some[k]])
      onEach()
    })
  }
  return [...out.values()].filter((list) => list.length > 1)
}

export interface SameGroup {
  size: number
  files: PathFile[]
}

/**
 * Files with the same content, whatever they are called. Only files of one size
 * are compared, and then byte by byte, so nothing is left to chance as it would
 * be with a checksum. Empty files are no copies of each other.
 */
export async function findSame(
  files: PathFile[],
  options: { signal?: AbortSignal; onProgress?: (done: number, total: number) => void } = {},
): Promise<SameGroup[]> {
  const bySize = new Map<number, PathFile[]>()
  for (const each of files) {
    if (!each.file.size) continue
    const list = bySize.get(each.file.size)
    if (list) list.push(each)
    else bySize.set(each.file.size, [each])
  }
  const sized = [...bySize.values()].filter((list) => list.length > 1).flat()
  let done = 0
  let total = sized.length
  const step = () => options.onProgress?.(++done, total)
  const alike = await groupBy(sized, ({ file }) => edges(file), step, options.signal)
  // a few that look alike are compared with each other; of many, each is summed up first
  const groups = alike.filter((list) => list.length <= FEW)
  const many = alike.filter((list) => list.length > FEW)
  total += many.reduce((sum, list) => sum + list.length, 0)
  for (const list of many) {
    groups.push(
      ...(await groupBy(list, ({ file }) => wholeSum(file, options.signal), step, options.signal)),
    )
  }
  total += groups.reduce((sum, list) => sum + list.length, 0)
  const out: SameGroup[] = []
  for (const list of groups) {
    const { size } = list[0].file
    const kinds: PathFile[][] = []
    for (const each of list) {
      if (options.signal?.aborted) throw abortError()
      let home: PathFile[] | undefined
      for (const known of kinds) {
        const at = await firstDifference(known[0].file, each.file, {
          signal: options.signal,
          // most files that differ do so near their start, so a large piece is a waste
          piece: 256 * 1024,
        })
        if (at === undefined) {
          home = known
          break
        }
      }
      if (home) home.push(each)
      else kinds.push([each])
      step()
    }
    out.push(...kinds.filter((known) => known.length > 1).map((known) => ({ size, files: known })))
  }
  // what frees the most room first
  return out.sort((a, b) => b.size * (b.files.length - 1) - a.size * (a.files.length - 1))
}

export const spareBytes = (groups: SameGroup[]) =>
  groups.reduce((sum, { size, files }) => sum + size * (files.length - 1), 0)

const cell = (text: string) => {
  // a sheet would run a name that starts like this as a formula
  const safe = /^[=+\-@\t]/.test(text) ? `'${text}` : text
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe
}

/** The groups as a table for a spreadsheet. */
export const sameCsv = (groups: SameGroup[]) =>
  [
    'Group,Bytes,File',
    ...groups.flatMap(({ size, files }, i) =>
      files.map(({ path }) => [String(i + 1), String(size), cell(path)].join(',')),
    ),
    '',
  ].join('\r\n')

export interface EndingShare {
  ending: string
  count: number
  bytes: number
}

/** How much room each kind of file takes, the largest first. */
export function byEnding(files: PathFile[]): EndingShare[] {
  const all = new Map<string, EndingShare>()
  for (const { file } of files) {
    const ending = /\.([^./\\]{1,12})$/.exec(file.name)?.[1].toLowerCase() ?? ''
    const own = all.get(ending) ?? { ending, count: 0, bytes: 0 }
    own.count++
    own.bytes += file.size
    all.set(ending, own)
  }
  return [...all.values()].sort((a, b) => b.bytes - a.bytes || b.count - a.count)
}
