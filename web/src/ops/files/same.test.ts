import { describe, expect, it } from 'vitest'
import { byEnding, findSame, firstDifference, sameCsv, spareBytes } from './same'

const file = (path: string, text: string) => ({
  path,
  file: new File([text], path.split('/').at(-1)!),
})

describe('firstDifference', () => {
  it('finds the place, across pieces too', async () => {
    const at = (a: string, b: string) => firstDifference(new Blob([a]), new Blob([b]), { piece: 4 })
    expect(await at('abcdefgh', 'abcdefgh')).toBeUndefined()
    expect(await at('abcdefgh', 'abcdeXgh')).toBe(5)
    expect(await at('abcd', 'abcdefgh')).toBe(4)
    expect(await at('', '')).toBeUndefined()
    expect(await at('', 'a')).toBe(0)
  })
})

describe('findSame', () => {
  it('goes by content and not by name', async () => {
    const all = [
      file('a/x.txt', 'same'),
      file('b/x.txt', 'diff'),
      file('c/y.doc', 'same'),
      file('z1', ''),
      file('z2', ''),
      file('d1', 'longer one'),
      file('d2', 'longer one'),
      file('d3', 'longer one'),
    ]
    const groups = await findSame(all)
    expect(groups.map(({ files }) => files.map(({ path }) => path))).toEqual([
      ['d1', 'd2', 'd3'],
      ['a/x.txt', 'c/y.doc'],
    ])
    expect(spareBytes(groups)).toBe(24)
  })
  it('is quick with many of one size', async () => {
    const many = Array.from({ length: 1500 }, (_, i) =>
      file(`f${i}`, String(i % 1490).padStart(1000, 'x')),
    )
    const from = performance.now()
    expect(await findSame(many)).toHaveLength(10)
    expect(performance.now() - from).toBeLessThan(4000)
  })
  it('is quick with many that only differ in the middle', async () => {
    const many = Array.from({ length: 300 }, (_, i) =>
      file(`f${i}`, 'x'.repeat(8000) + String(i % 299).padStart(6, '0') + 'x'.repeat(8000)),
    )
    const from = performance.now()
    expect(await findSame(many)).toHaveLength(1)
    expect(performance.now() - from).toBeLessThan(4000)
  })
  it('finds a difference in the middle', async () => {
    const [a, b] = ['m', 'n'].map((sign) =>
      file(sign, 'x'.repeat(20_000) + sign + 'x'.repeat(20_000)),
    )
    expect(await findSame([a, b])).toEqual([])
  })
  it('stops when asked to', async () => {
    const signal = AbortSignal.abort()
    await expect(findSame([file('a', 'x'), file('b', 'x')], { signal })).rejects.toThrow()
  })
})

it('writes a list no sheet would run', async () => {
  const groups = await findSame([file('=cmd', 'x'), file('a,b', 'x')])
  expect(sameCsv(groups)).toBe('Group,Bytes,File\r\n1,1,\'=cmd\r\n1,1,"a,b"\r\n')
})

it('adds up kinds', () => {
  expect(byEnding([file('a.TXT', 'xx'), file('b.txt', 'x'), file('c', 'xxxx')])).toEqual([
    { ending: '', count: 1, bytes: 4 },
    { ending: 'txt', count: 2, bytes: 3 },
  ])
})
