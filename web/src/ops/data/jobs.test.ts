import { describe, expect, it } from 'vitest'
import { runData } from './run'
import { readHead } from './source'

// there are no workers in Node, so these take the same path a browser without them would

const options = { shape: 'objects', hasHeader: true, typed: true, indent: 0 } as const
const convert = (content: BlobPart, name = 'people.csv') =>
  runData('csvToJson', { file: new File([content], name), options })

describe('csvToJson job', () => {
  it('finds the separator, names the file and counts what it did', async () => {
    const [out] = await convert('id;name\n1;Asha\n2;José\n')
    expect(out.file.name).toBe('people.json')
    expect(await out.file.text()).toBe('[{"id":1,"name":"Asha"},{"id":2,"name":"José"}]\n')
    expect(out).toMatchObject({ note: '2 rows · 2 columns', warning: undefined })
  })

  it('says when the encoding was a guess', async () => {
    const [out] = await convert(new Uint8Array([0x61, 0x0a, 0xe9, 0x0a]))
    expect(await out.file.text()).toBe('[{"a":"é"}]\n')
    expect(out.warning).toContain('Windows-1252')
  })

  it('turns away files that are not text, with a reason', async () => {
    await expect(convert(new Uint8Array([0x50, 0x4b, 3, 4, 0]))).rejects.toThrow('workbook')
    await expect(convert(new Uint8Array([0x61, 0, 0, 1]))).rejects.toThrow('not a text file')
    await expect(convert('')).rejects.toThrow('nothing in this file')
  })

  it('does not start once stopped', async () => {
    const stopped = AbortSignal.abort()
    const file = new File(['a\n1\n'], 'a.csv')
    await expect(runData('csvToJson', { file, options }, stopped)).rejects.toThrow()
  })
})

describe('readHead', () => {
  it('reads only the start of a large file, whatever character it stops in', async () => {
    // three bytes each, and 256 KB is not a multiple of three
    const head = await readHead(new File(['न'.repeat(200_000)], 'big.txt'))
    expect(head).toMatchObject({ partial: true, encoding: 'utf-8', guessed: false })
    expect(head.text).toBe('न'.repeat(Math.floor((256 * 1024) / 3)))
    expect((await readHead(new File(['a,b'], 'a.csv'))).partial).toBe(false)
  })
})
