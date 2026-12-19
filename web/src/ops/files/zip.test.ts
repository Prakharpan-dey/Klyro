import JSZip from 'jszip'
import { describe, expect, it } from 'vitest'
import { dedupeName } from './read'
import {
  checkArchive,
  createZip,
  entryToFile,
  extractEntry,
  isUnsafePath,
  readZip,
  rezipEntries,
  safePath,
  zipFileName,
  ZipError,
  type ZipEntry,
} from './zip'

const enc = new TextEncoder()

async function zipOf(files: Record<string, string | Uint8Array>, deflate = true) {
  const zip = new JSZip()
  for (const [name, data] of Object.entries(files)) zip.file(name, data)
  const bytes = await zip.generateAsync({
    type: 'uint8array',
    compression: deflate ? 'DEFLATE' : 'STORE',
  })
  return bytes
}

describe('createZip', () => {
  it('packs files that read back intact, with duplicate names kept apart', async () => {
    const big = new Uint8Array(50_000).fill(65)
    const files = [
      new File(['first'], 'notes.txt'),
      new File(['second'], 'notes.txt'),
      new File(['third'], 'NOTES.txt'),
      new File([big], 'a.bin'),
    ]
    const out = await createZip(files, { level: 'max', name: 'bundle' })
    expect(out.file.name).toBe('bundle.zip')
    expect(out.inputSize).toBe(5 + 6 + 5 + 50_000)
    expect(out.renamed).toBe(2)
    // highly repetitive input, so deflate must have shrunk it
    expect(out.file.size).toBeLessThan(out.inputSize)

    const listing = await readZip(out.file)
    expect(listing.entries.map((e) => e.name)).toEqual([
      'notes.txt',
      'notes (2).txt',
      'NOTES (3).txt',
      'a.bin',
    ])
    const texts = await Promise.all(
      listing.entries
        .slice(0, 3)
        .map(async (e) => new TextDecoder().decode(await extractEntry(out.file, e))),
    )
    expect(texts).toEqual(['first', 'second', 'third'])
    expect(await extractEntry(out.file, listing.entries[3])).toEqual(big)
  })

  it('stores without compressing when asked', async () => {
    const out = await createZip([new File([new Uint8Array(1000)], 'z')], {
      level: 'store',
      name: 'x.zip',
    })
    const [entry] = (await readZip(out.file)).entries
    expect(entry.method).toBe(0)
    expect(entry.compressedSize).toBe(1000)
    expect(out.file.name).toBe('x.zip')
  })

  it('names the archive sensibly', () => {
    expect(zipFileName('  ')).toBe('archive.zip')
    expect(zipFileName('../a/b.ZIP')).toBe('b.zip')
  })
})

describe('dedupeName', () => {
  it('numbers repeats inside the same folder', () => {
    const taken = new Set<string>()
    expect(
      ['a/x.txt', 'a/x.txt', 'x', 'x', '.env', '.env'].map((n) => dedupeName(n, taken)),
    ).toEqual(['a/x.txt', 'a/x (2).txt', 'x', 'x (2)', '.env', '.env (2)'])
  })
})

describe('readZip', () => {
  it('lists folders, sizes, dates and both compression methods', async () => {
    for (const deflate of [true, false]) {
      const bytes = await zipOf(
        { 'docs/readme.md': '# hi', 'docs/img/a.png': new Uint8Array(300) },
        deflate,
      )
      const listing = await readZip(new Blob([bytes as BlobPart]))
      const files = listing.entries.filter((e) => !e.dir)
      expect(files.map((e) => [e.name, e.size])).toEqual([
        ['docs/readme.md', 4],
        ['docs/img/a.png', 300],
      ])
      expect(listing.entries.some((e) => e.dir && e.name === 'docs/')).toBe(true)
      expect(files[0].date).toBeInstanceOf(Date)
      expect(await entryToFile(new Blob([bytes as BlobPart]), files[0]).then((f) => f.text())).toBe(
        '# hi',
      )
    }
  })

  it('shows a traversal name but never uses it as a path', async () => {
    const bytes = await zipOf({ '../evil.txt': 'gotcha', 'ok.txt': 'fine' })
    const blob = new Blob([bytes as BlobPart])
    const listing = await readZip(blob)
    const evil = listing.entries.find((e) => e.name === '../evil.txt')!
    expect(evil.unsafe).toBe(true)
    expect(evil.safePath).toBe('evil.txt')
    const saved = await entryToFile(blob, evil)
    expect(saved.name).toBe('evil.txt')

    const rezipped = await rezipEntries(blob, listing.entries, 'out')
    const names = (await readZip(rezipped)).entries.map((e) => e.name)
    expect(names.sort()).toEqual(['evil.txt', 'ok.txt'])
  })

  it('judges paths', () => {
    expect(isUnsafePath('../a')).toBe(true)
    expect(isUnsafePath('a/../../b')).toBe(true)
    expect(isUnsafePath('/etc/passwd')).toBe(true)
    expect(isUnsafePath('C:\\Windows\\x')).toBe(true)
    expect(isUnsafePath('a/b..c/d')).toBe(false)
    expect(safePath('C:\\Windows\\..\\x')).toBe('Windows/x')
    expect(safePath('./a//b/')).toBe('a/b')
  })

  it('refuses things that are not zips', async () => {
    await expect(readZip(new Blob(['hello']))).rejects.toBeInstanceOf(ZipError)
    await expect(readZip(new Blob([new Uint8Array(5000)]))).rejects.toThrow(/not a zip/)
  })

  it('flags encrypted entries and refuses to unpack them', async () => {
    const bytes = await zipOf({ 'secret.txt': 'x', 'open.txt': 'y' }, false)
    // set bit 0 of the general purpose flags in the first central directory record
    const view = new DataView(bytes.buffer)
    for (let i = bytes.length - 22; i >= 0; i--) {
      if (view.getUint32(i, true) === 0x02014b50) {
        if (new TextDecoder().decode(bytes.subarray(i + 46, i + 56)) === 'secret.txt') {
          view.setUint16(i + 8, view.getUint16(i + 8, true) | 1, true)
        }
      }
    }
    const blob = new Blob([bytes as BlobPart])
    const listing = await readZip(blob)
    const secret = listing.entries.find((e) => e.name === 'secret.txt')!
    expect(secret.encrypted).toBe(true)
    await expect(extractEntry(blob, secret)).rejects.toThrow(/password-protected/)
    const open = listing.entries.find((e) => e.name === 'open.txt')!
    expect(new TextDecoder().decode(await extractEntry(blob, open))).toBe('y')
  })
})

describe('zip bomb guards', () => {
  const entry = (over: Partial<ZipEntry>): ZipEntry => ({
    name: 'x',
    safePath: 'x',
    unsafe: false,
    dir: false,
    encrypted: false,
    method: 8,
    compressedSize: 100,
    size: 100,
    crc: 0,
    offset: 0,
    ...over,
  })

  it('refuses more than 2 GB in total', () => {
    const entries = [
      entry({ size: 1.5 * 1024 ** 3 }),
      entry({ size: 1.5 * 1024 ** 3, offset: 200 }),
    ]
    expect(() => checkArchive({ entries, totalSize: 3 * 1024 ** 3 }, 1000)).toThrow(/2 GB/)
  })

  it('refuses an absurd compression ratio', () => {
    const entries = [entry({ size: 500 * 1024 ** 2, compressedSize: 500 * 1024 })]
    expect(() => checkArchive({ entries, totalSize: entries[0].size }, 10 ** 7)).toThrow(/zip bomb/)
  })

  it('lets a well-compressed but ordinary file through', () => {
    const entries = [entry({ size: 5 * 1024 ** 2, compressedSize: 5 * 1024 })]
    expect(() => checkArchive({ entries, totalSize: entries[0].size }, 10 ** 7)).not.toThrow()
  })

  it('refuses entries that share stored bytes', () => {
    const entries = [entry({ offset: 0 }), entry({ offset: 50 })]
    expect(() => checkArchive({ entries, totalSize: 200 }, 1000)).toThrow(/share/)
  })

  it('refuses an archive whose directory claims more than 2 GB', async () => {
    const bytes = await zipOf({ 'a.txt': 'hello' })
    const view = new DataView(bytes.buffer)
    for (let i = bytes.length - 22; i >= 0; i--) {
      if (view.getUint32(i, true) === 0x02014b50) view.setUint32(i + 24, 0xfffffff0, true)
    }
    await expect(readZip(new Blob([bytes as BlobPart]))).rejects.toThrow(/more than 2 GB/)
  })

  it('stops inflating when an entry grows past its stated size', async () => {
    const bytes = await zipOf({ 'a.txt': 'x'.repeat(5000) })
    const blob = new Blob([bytes as BlobPart])
    const [real] = (await readZip(blob)).entries
    await expect(extractEntry(blob, { ...real, size: 100 })).rejects.toThrow(
      /more than the archive says/,
    )
  })

  it('catches damaged data by its checksum', async () => {
    const bytes = await zipOf({ 'a.txt': 'hello world' }, false)
    const blob = new Blob([bytes as BlobPart])
    const [real] = (await readZip(blob)).entries
    await expect(extractEntry(blob, { ...real, crc: real.crc ^ 1 })).rejects.toThrow(/checksum/)
  })

  it('reads text as UTF-8 even without the flag', async () => {
    const bytes = await zipOf({ 'café.txt': enc.encode('x') })
    const listing = await readZip(new Blob([bytes as BlobPart]))
    expect(listing.entries[0].name).toBe('café.txt')
  })
})
