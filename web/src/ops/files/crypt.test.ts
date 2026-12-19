import { describe, expect, it } from 'vitest'
import {
  decryptFile,
  encryptFile,
  HEADER_SIZE,
  isKlyroFile,
  ITERATIONS,
  NotKlyroFileError,
  parseHeader,
  passwordStrength,
  safeFileName,
  TAG_SIZE,
  WrongPasswordError,
} from './crypt'

// the real round count is checked once; the rest run with a light one to stay fast
const fast = { iterations: 1000 }

async function bytesOf(blob: Blob) {
  return new Uint8Array(await blob.arrayBuffer())
}

function sample(n: number) {
  return new Uint8Array(n).map((_, i) => (i * 13 + 5) & 0xff)
}

describe('file encryption', () => {
  it('round-trips the bytes and the name with the full 600,000 rounds', async () => {
    const plain = sample(10_000)
    const sealed = await encryptFile(new Blob([plain]), 'report.pdf', 'correct horse')
    expect(ITERATIONS).toBe(600_000)
    expect(sealed.name).toBe('report.pdf.klyro')
    expect(sealed.size).toBe(HEADER_SIZE + 2 + 'report.pdf'.length + plain.length + TAG_SIZE)

    const opened = await decryptFile(sealed, sealed.name, 'correct horse')
    expect(opened.name).toBe('report.pdf')
    expect(await bytesOf(opened)).toEqual(plain)
  })

  it('restores the real name even when the .klyro was renamed', async () => {
    const sealed = await encryptFile(new Blob([sample(10)]), 'naïve résumé.docx', 'pw', fast)
    const opened = await decryptFile(sealed, 'whatever.bin', 'pw', fast)
    expect(opened.name).toBe('naïve résumé.docx')
  })

  it('handles an empty file', async () => {
    const sealed = await encryptFile(new Blob([]), 'empty.txt', 'pw', fast)
    const opened = await decryptFile(sealed, sealed.name, 'pw', fast)
    expect(opened.size).toBe(0)
    expect(opened.name).toBe('empty.txt')
  })

  it('uses a fresh salt and nonce every time', async () => {
    const a = await bytesOf(await encryptFile(new Blob([sample(10)]), 'a', 'pw', fast))
    const b = await bytesOf(await encryptFile(new Blob([sample(10)]), 'a', 'pw', fast))
    expect(a.subarray(7, 35)).not.toEqual(b.subarray(7, 35))
  })

  it('rejects a wrong password with a clear error', async () => {
    const sealed = await encryptFile(new Blob([sample(100)]), 'a.txt', 'right', fast)
    await expect(decryptFile(sealed, sealed.name, 'wrong', fast)).rejects.toBeInstanceOf(
      WrongPasswordError,
    )
    await expect(decryptFile(sealed, sealed.name, 'wrong', fast)).rejects.toThrow(/Wrong password/)
  })

  it('rejects a single flipped byte in the ciphertext or the header', async () => {
    const sealed = await bytesOf(await encryptFile(new Blob([sample(100)]), 'a', 'pw', fast))
    for (const at of [HEADER_SIZE + 5, sealed.length - 1, 10, 30]) {
      const tampered = sealed.slice()
      tampered[at] ^= 1
      await expect(
        decryptFile(new Blob([tampered]), 'a.klyro', 'pw', fast),
        `byte ${at}`,
      ).rejects.toBeInstanceOf(WrongPasswordError)
    }
  })

  it('says plainly when a file is not one of ours', async () => {
    const other = new Blob([
      new TextEncoder().encode('%PDF-1.7 and so on and so forth, long enough'),
    ])
    expect(await isKlyroFile(other)).toBe(false)
    await expect(decryptFile(other, 'scan.pdf', 'pw', fast)).rejects.toBeInstanceOf(
      NotKlyroFileError,
    )
    await expect(decryptFile(new Blob([]), 'empty', 'pw')).rejects.toThrow(/isn't a file this tool/)
  })
})

describe('the container header', () => {
  it('parses magic, version, salt and nonce', async () => {
    const sealed = await bytesOf(await encryptFile(new Blob([sample(3)]), 'a', 'pw', fast))
    expect(new TextDecoder().decode(sealed.subarray(0, 6))).toBe('KLYRO1')
    expect(await isKlyroFile(new Blob([sealed]))).toBe(true)
    const header = parseHeader(sealed)
    expect(header.version).toBe(1)
    expect(header.salt).toEqual(sealed.subarray(7, 23))
    expect(header.iv).toEqual(sealed.subarray(23, 35))
  })

  it('names an unknown version rather than calling it a wrong password', () => {
    const bytes = new Uint8Array(HEADER_SIZE + TAG_SIZE)
    bytes.set(new TextEncoder().encode('KLYRO1'))
    bytes[6] = 9
    expect(() => parseHeader(bytes)).toThrow(/version 9/)
  })
})

describe('helpers', () => {
  it('cleans a stored name before it becomes a file name', () => {
    expect(safeFileName('../../etc/passwd', 'x.klyro')).toBe('passwd')
    expect(safeFileName('a<b>.txt', 'x.klyro')).toBe('a_b_.txt')
    expect(safeFileName('..', 'x.klyro')).toBe('x')
    expect(safeFileName('', 'blob')).toBe('blob.decrypted')
  })

  it('grades passwords roughly', () => {
    expect(passwordStrength('').score).toBe(0)
    expect(passwordStrength('abc').score).toBe(0)
    expect(passwordStrength('aaaaaaaaaaaaaaaaaaaa').score).toBe(0)
    expect(passwordStrength('blue-Kettle-71').score).toBeGreaterThanOrEqual(2)
    expect(passwordStrength('correct horse battery staple 1990!').score).toBe(3)
  })
})
