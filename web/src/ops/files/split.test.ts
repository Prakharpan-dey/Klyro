import { describe, expect, it } from 'vitest'
import { describeMissing, joinParts, parsePartName, splitFile } from './split'

function sample(n: number) {
  return new Uint8Array(n).map((_, i) => (i * 17 + 1) & 0xff)
}

async function bytesOf(blob: Blob) {
  return new Uint8Array(await blob.arrayBuffer())
}

describe('splitFile', () => {
  it('cuts by size with a short last part, and joins back byte for byte', async () => {
    const data = sample(10_007)
    const parts = splitFile(new Blob([data]), 'video.mp4', { by: 'size', bytes: 3000 })
    expect(parts.map((p) => p.name)).toEqual([
      'video.mp4.001',
      'video.mp4.002',
      'video.mp4.003',
      'video.mp4.004',
    ])
    expect(parts.map((p) => p.size)).toEqual([3000, 3000, 3000, 1007])

    // shuffled on purpose: the order comes from the names, not the drop order
    const joined = joinParts([parts[2], parts[0], parts[3], parts[1]])
    expect(joined.missing).toEqual([])
    expect(joined.file.name).toBe('video.mp4')
    expect(await bytesOf(joined.file)).toEqual(data)
  })

  it('cuts into a number of parts', async () => {
    const data = sample(1001)
    const parts = splitFile(new Blob([data]), 'a.bin', { by: 'count', parts: 3 })
    expect(parts.map((p) => p.size)).toEqual([334, 334, 333])
    expect(await bytesOf(joinParts(parts).file)).toEqual(data)
  })

  it('widens the numbering past 999 parts', () => {
    const parts = splitFile(new Blob([sample(1200)]), 'a', { by: 'size', bytes: 1 })
    expect(parts[0].name).toBe('a.0001')
    expect(parts.at(-1)!.name).toBe('a.1200')
  })

  it('refuses plans that make no sense', () => {
    const blob = new Blob([sample(100)])
    expect(() => splitFile(blob, 'a', { by: 'size', bytes: 0 })).toThrow()
    expect(() => splitFile(blob, 'a', { by: 'size', bytes: 500 })).toThrow(/one part/)
    expect(() => splitFile(blob, 'a', { by: 'count', parts: 1 })).toThrow()
    expect(() => splitFile(new Blob([]), 'a', { by: 'count', parts: 2 })).toThrow(/empty/)
  })
})

describe('joinParts', () => {
  const part = (name: string, text = name) => new File([text], name)

  it('sorts by number, not by text', async () => {
    const parts = Array.from({ length: 12 }, (_, i) =>
      part(`x.${String(i + 1).padStart(3, '0')}`, String.fromCharCode(65 + i)),
    ).reverse()
    expect(await joinParts(parts).file.text()).toBe('ABCDEFGHIJKL')
  })

  it('reports gaps', () => {
    const { missing } = joinParts([part('a.001'), part('a.002'), part('a.005')])
    expect(missing).toEqual([3, 4])
    expect(describeMissing(missing)).toBe('parts 3 and 4')
    expect(describeMissing([2])).toBe('part 2')
    expect(describeMissing([1, 2, 3, 4, 5, 6, 7])).toBe('7 parts, from 1 to 7')
  })

  it('refuses mixed, unnumbered or repeated parts', () => {
    expect(() => joinParts([part('a.001'), part('b.002')])).toThrow(/different files/)
    expect(() => joinParts([part('a.001'), part('notes.txt')])).toThrow(/part number/)
    expect(() => joinParts([part('a.001'), part('a.001')])).toThrow(/twice/)
    expect(() => joinParts([])).toThrow()
  })

  it('reads names', () => {
    expect(parsePartName('backup.tar.gz.017')).toEqual({ base: 'backup.tar.gz', index: 17 })
    expect(parsePartName('photo.jpg')).toBeUndefined()
    expect(parsePartName('track.01')).toBeUndefined()
  })
})
