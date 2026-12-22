import { describe, expect, it } from 'vitest'
import { decodeText } from './text'

const utf16 = (text: string, little: boolean) => {
  const bytes = new Uint8Array(text.length * 2)
  const view = new DataView(bytes.buffer)
  for (let i = 0; i < text.length; i++) view.setUint16(i * 2, text.charCodeAt(i), little)
  return bytes
}

describe('decodeText', () => {
  const text = 'नाम,José,😀\r\n'

  it('reads UTF-8 with and without a mark', () => {
    const bytes = new TextEncoder().encode(text)
    const plain = { text, encoding: 'utf-8', marked: false, guessed: false }
    expect(decodeText(bytes)).toEqual(plain)
    expect(decodeText(new Uint8Array([0xef, 0xbb, 0xbf, ...bytes]))).toEqual({
      ...plain,
      marked: true,
    })
  })

  it('reads UTF-16 in either byte order when it is marked', () => {
    expect(decodeText(utf16(`\uFEFF${text}`, true))).toMatchObject({ text, encoding: 'utf-16le' })
    expect(decodeText(utf16(`\uFEFF${text}`, false))).toMatchObject({ text, encoding: 'utf-16be' })
  })

  it('falls back to Windows-1252 and says it was a guess', () => {
    // "José" as an old Windows program saves it
    const bytes = new Uint8Array([0x4a, 0x6f, 0x73, 0xe9])
    expect(decodeText(bytes)).toMatchObject({
      text: 'José',
      encoding: 'windows-1252',
      guessed: true,
    })
  })

  it('does not mistake a character cut in half for another encoding', () => {
    const bytes = new TextEncoder().encode('José')
    expect(decodeText(bytes.slice(0, 4), true)).toMatchObject({ text: 'Jos', encoding: 'utf-8' })
    expect(decodeText(bytes.slice(0, 4)).guessed).toBe(true)
  })

  it('reads an empty file as no text', () => {
    expect(decodeText(new Uint8Array())).toMatchObject({ text: '', guessed: false })
  })
})
