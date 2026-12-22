import { describe, expect, it } from 'vitest'
import { readMeta } from '@/lib/fileMeta'
import { isCutShort } from './heic'

/** A box as the format writes it: length, name, contents. */
function box(name: string, contents: number, long = false): Uint8Array<ArrayBuffer> {
  const head = long ? 16 : 8
  const bytes = new Uint8Array(head + contents).fill(7)
  const view = new DataView(bytes.buffer)
  view.setUint32(0, long ? 1 : bytes.length)
  for (let i = 0; i < 4; i++) bytes[4 + i] = name.charCodeAt(i)
  if (long) view.setBigUint64(8, BigInt(bytes.length))
  return bytes
}

const whole = (long = false) =>
  new Blob([box('ftyp', 16), box('meta', 200), box('mdat', 900, long)])

describe('isCutShort', () => {
  it('passes a whole photo, with short and with 64-bit lengths', async () => {
    expect(await isCutShort(whole())).toBe(false)
    expect(await isCutShort(whole(true))).toBe(false)
  })

  it('notices a photo that ends inside any of its parts', async () => {
    for (const photo of [whole(), whole(true)]) {
      for (const at of [12, 100, 240, 600, photo.size - 1]) {
        expect(await isCutShort(photo.slice(0, at)), `cut at ${at}`).toBe(true)
      }
    }
  })

  it('is not alarmed by what a phone adds after the photo', async () => {
    const extra = new Uint8Array(190).fill(0x80)
    expect(await isCutShort(new Blob([whole(), extra]))).toBe(false)
  })

  it('says nothing about a last part that runs to the end of the file', async () => {
    const open = box('mdat', 500)
    new DataView(open.buffer).setUint32(0, 0)
    expect(await isCutShort(new Blob([box('ftyp', 16), open]))).toBe(false)
  })

  it('leaves files that are not HEIC, or are empty, to the decoder', async () => {
    expect(await isCutShort(new Blob([]))).toBe(false)
    expect(await isCutShort(new Blob(['not a picture at all, just words']))).toBe(false)
  })

  it('stops on a length too small to be real instead of going round forever', async () => {
    const broken = box('meta', 20)
    new DataView(broken.buffer).setUint32(0, 3)
    expect(await isCutShort(new Blob([broken]))).toBe(false)
  })
})

describe('readMeta', () => {
  it('marks a cut-off HEIC by name alone, and leaves other pictures out of it', async () => {
    const half = whole().slice(0, 600)
    expect((await readMeta(new File([half], 'a.heic'))).cutShort).toBe(true)
    expect((await readMeta(new File([whole()], 'a.heic'))).cutShort).toBe(false)
    expect(
      (await readMeta(new File([half], 'a.jpg', { type: 'image/jpeg' }))).cutShort,
    ).toBeUndefined()
  })
})
