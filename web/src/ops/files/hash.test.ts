import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { crc32, Crc32 } from './crc32'
import { findMatches, guessAlgorithm, hashFile, hashReport, normalizeHash } from './hash'
import { md5, Md5 } from './md5'
import { forEachChunk } from './read'

const text = (s: string) => new TextEncoder().encode(s)

describe('md5', () => {
  // the test suite from RFC 1321, appendix A.5
  const suite: [string, string][] = [
    ['', 'd41d8cd98f00b204e9800998ecf8427e'],
    ['a', '0cc175b9c0f1b6a831c399e269772661'],
    ['abc', '900150983cd24fb0d6963f7d28e17f72'],
    ['message digest', 'f96b697d7cb7938d525a2f31aaf161d0'],
    ['abcdefghijklmnopqrstuvwxyz', 'c3fcd3d76192e4007dfb496cca67e13b'],
    [
      'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789',
      'd174ab98d277d9f5a5611c2c9f419d9f',
    ],
    [
      '12345678901234567890123456789012345678901234567890123456789012345678901234567890',
      '57edf4a22be3c955ac49da2e2107b67a',
    ],
  ]
  it.each(suite)('md5(%j)', (input, expected) => {
    expect(md5(text(input))).toBe(expected)
  })

  it('gives the same answer however the bytes are cut up', () => {
    const bytes = new Uint8Array(1000).map((_, i) => (i * 31) & 0xff)
    const whole = md5(bytes)
    for (const step of [1, 7, 63, 64, 65, 200]) {
      const h = new Md5()
      for (let i = 0; i < bytes.length; i += step) h.update(bytes.subarray(i, i + step))
      expect(h.hex(), `step ${step}`).toBe(whole)
    }
    expect(whole).toBe(createHash('md5').update(bytes).digest('hex'))
  })

  it('pads correctly at the 55/56/64 byte boundaries', () => {
    for (const n of [55, 56, 57, 63, 64, 65, 119, 120]) {
      const bytes = new Uint8Array(n).fill(0x61)
      expect(md5(bytes), `${n} bytes`).toBe(createHash('md5').update(bytes).digest('hex'))
    }
  })
})

describe('crc32', () => {
  it('matches the standard check value', () => {
    expect(crc32(text('123456789')).toString(16)).toBe('cbf43926')
    expect(new Crc32().update(text('')).hex()).toBe('00000000')
  })

  it('streams', () => {
    const c = new Crc32().update(text('12345')).update(text('6789'))
    expect(c.hex()).toBe('cbf43926')
  })
})

describe('hashFile', () => {
  it('computes all six for a small file', async () => {
    const result = await hashFile(new File([text('abc')], 'abc.txt'))
    expect(result.hashes).toEqual({
      md5: '900150983cd24fb0d6963f7d28e17f72',
      sha1: 'a9993e364706816aba3e25717850c26c9cd0d89d',
      sha256: 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
      sha384:
        'cb00753f45a35e8bb5a03d699ac65007272c32ab0eded1631a8b605a43ff5bed8086072ba1e7cc2358baeca134c825a7',
      sha512:
        'ddaf35a193617abacc417349ae20413112e6fa4e89a97ea20a9eeee64b55d39a2192992a274fc1a836ba3c23a3feebbd454d4423643ce80e2a9ac94fa54ca49f',
      crc32: '352441c2',
    })
  })

  it('agrees with node across chunk boundaries', async () => {
    const bytes = new Uint8Array(3 * 1024 * 1024 + 17).map((_, i) => (i * 7 + 3) & 0xff)
    const file = new File([bytes], 'x.bin')
    const fractions: number[] = []

    // small chunks, so the streaming path crosses many boundaries
    const m = new Md5()
    await forEachChunk(file, (b) => m.update(b), { chunkSize: 100_003 })
    expect(m.hex()).toBe(createHash('md5').update(bytes).digest('hex'))

    const { hashes } = await hashFile(file, { onProgress: (f) => fractions.push(f) })
    expect(hashes.md5).toBe(createHash('md5').update(bytes).digest('hex'))
    expect(hashes.sha256).toBe(createHash('sha256').update(bytes).digest('hex'))
    expect(hashes.sha512).toBe(createHash('sha512').update(bytes).digest('hex'))
    expect(hashes.crc32).toBe(new Crc32().update(bytes).hex())
    expect(fractions.at(-1)).toBe(1)
  })
})

describe('comparing a pasted hash', () => {
  const results = [
    {
      name: 'abc.txt',
      size: 3,
      hashes: {
        md5: '900150983cd24fb0d6963f7d28e17f72',
        sha256: 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
      },
    },
  ]

  it('ignores case and whitespace', () => {
    expect(normalizeHash('  BA78 16bf\n')).toBe('ba7816bf')
    expect(findMatches(' 900150983CD24FB0D6963F7D28E17F72 ', results)).toEqual([
      { file: 'abc.txt', algorithm: 'MD5' },
    ])
  })

  it('says no when nothing matches', () => {
    expect(findMatches('deadbeef', results)).toEqual([])
    expect(findMatches('   ', results)).toEqual([])
  })

  it('guesses the algorithm from the length', () => {
    expect(guessAlgorithm('cbf43926')).toBe('CRC32')
    expect(guessAlgorithm('d41d8cd98f00b204e9800998ecf8427e')).toBe('MD5')
    expect(guessAlgorithm('not a hash')).toBeUndefined()
  })

  it('writes a sha256sum-style report', () => {
    expect(hashReport(results)).toContain(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad  abc.txt',
    )
  })
})
