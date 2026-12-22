import { describe, expect, it } from 'vitest'
import { eachFile, keepGood, uniqueNames } from './batch'
import type { OutputFile } from './types'

const out = (name: string, warning?: string): OutputFile => ({
  file: new File(['x'], name, { type: 'image/png' }),
  sourceName: name,
  sourceSize: 1,
  warning,
})

const files = ['a.jpg', 'bad.jpg', 'c.png'].map((n) => new File(['x'], n))

describe('keepGood', () => {
  it('keeps the good results and names the bad file', () => {
    const r = keepGood(files, [
      { status: 'fulfilled', value: out('a.jpg') },
      { status: 'rejected', reason: new Error('could not be decoded') },
      { status: 'fulfilled', value: out('c.png', 'Bigger than before.') },
    ])
    expect(r.map((o) => o.file.name)).toEqual(['a.jpg', 'c.png'])
    expect(r[0].warning).toBe('Skipped one file. bad.jpg: could not be decoded')
    expect(r[1].warning).toBe('Bigger than before.')
  })

  it('throws with the file name when nothing worked', () => {
    expect(() =>
      keepGood(files.slice(1, 2), [{ status: 'rejected', reason: new Error('nope') }]),
    ).toThrow('bad.jpg: nope')
  })

  it('does not name the file twice when the reason already does', () => {
    const reason = new Error('bad.jpg is password protected')
    expect(() => keepGood(files.slice(1, 2), [{ status: 'rejected', reason }])).toThrow(
      /^bad\.jpg is password protected$/,
    )
  })

  it('passes a clean batch through untouched', () => {
    const value = out('a.jpg')
    expect(keepGood(files.slice(0, 1), [{ status: 'fulfilled', value }])[0]).toBe(value)
  })
})

describe('eachFile', () => {
  const task = (file: File) =>
    file.name.startsWith('bad')
      ? Promise.reject(new Error('damaged'))
      : Promise.resolve(out(file.name))

  it('carries on past a bad file and names it', async () => {
    const r = await eachFile(files, task)
    expect(r.map((o) => o.file.name)).toEqual(['a.jpg', 'c.png'])
    expect(r[0].warning).toBe('Skipped one file. bad.jpg: damaged')
  })

  it('takes several files, or none, from one', async () => {
    const r = await eachFile(files, async (f) => (f.name === 'a.jpg' ? [out('1'), out('2')] : []))
    expect(r.map((o) => o.file.name)).toEqual(['1', '2'])
  })

  it('says a reason once when every file fails the same way', async () => {
    await expect(
      eachFile(files, () => Promise.reject(new Error('Wrong password'))),
    ).rejects.toThrow(/^None of the files worked\. Wrong password$/)
  })

  it('stops at once when the run is stopped', async () => {
    const stop = new AbortController()
    const seen: string[] = []
    const run = eachFile(
      files,
      async (f) => {
        seen.push(f.name)
        stop.abort()
        throw new Error('Stopped')
      },
      stop.signal,
    )
    await expect(run).rejects.toThrow('Stopped')
    expect(seen).toEqual(['a.jpg'])
  })
})

describe('uniqueNames', () => {
  it('numbers repeated names, case-insensitively', () => {
    const r = uniqueNames([out('pic.webp'), out('PIC.webp'), out('pic.webp'), out('other')])
    expect(r.map((o) => o.file.name)).toEqual(['pic.webp', 'PIC (2).webp', 'pic (3).webp', 'other'])
  })
})
