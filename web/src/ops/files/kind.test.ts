import { describe, expect, it } from 'vitest'
import { hexLines } from './details'
import { kindOfBytes, kindOfText, kindOfZip, readAsText, wrongEnding } from './kind'

const bytes = (text: string) => Uint8Array.from(text, (c) => c.charCodeAt(0))
const label = (text: string) => kindOfBytes(bytes(text.padEnd(80, '\0')))?.label

describe('kindOfBytes', () => {
  it.each([
    ['\xff\xd8\xff\xe0', 'JPEG picture'],
    ['\x89PNG\r\n\x1a\n', 'PNG picture'],
    ['RIFF\x10\0\0\0WEBPVP8 ', 'WebP picture'],
    ['RIFF\x10\0\0\0WAVEfmt ', 'WAV sound'],
    ['\0\0\0\x18ftypheic', 'HEIC picture'],
    ['\0\0\0\x18ftypavif', 'AVIF picture'],
    ['\0\0\0\x18ftypM4A ', 'M4A sound'],
    ['\0\0\0\x14ftypqt  ', 'QuickTime video'],
    ['\0\0\0\x18ftypisom', 'MP4 video'],
    ['\x1a\x45\xdf\xa3\x01\0\0\x42\x82\x84webm', 'WebM video or sound'],
    ['\x1a\x45\xdf\xa3\x01\0\0\x42\x82\x88matroska', 'Matroska video'],
    ['%PDF-1.7', 'PDF document'],
    ['PK\x03\x04', 'ZIP archive'],
    ['\xff\xfb\x90\x64', 'MP3 sound'],
    ['\xff\xf1\x50\x80', 'AAC sound'],
    ['OTTO', 'OpenType font'],
    [`BM${'\x01'.repeat(12)}\x28\0\0\0`, 'BMP picture'],
  ])('%j', (start, wanted) => expect(label(start)).toBe(wanted))
  it('does not take words for something else', () => {
    for (const text of [
      'BMW is a car, and so are other things.',
      'MZ is short',
      'true story',
      'ID3 tags',
      'OTTO',
    ])
      expect(kindOfBytes(bytes(text)), text).toBeUndefined()
    // UTF-16 begins with two bytes that are nearly those of an MP3
    expect(kindOfBytes(bytes('\xff\xfeH\0i\0'))).toBeUndefined()
  })
})

describe('kindOfZip', () => {
  it('knows documents by what is in them', () => {
    expect(kindOfZip(['[Content_Types].xml', 'word/document.xml']).label).toBe('Word document')
    expect(kindOfZip(['[Content_Types].xml', 'ppt/presentation.xml']).label).toBe(
      'PowerPoint slides',
    )
    expect(kindOfZip(['mimetype', 'x'], 'application/epub+zip').label).toBe('EPUB book')
    expect(kindOfZip(['a.txt']).label).toBe('ZIP archive')
  })
})

describe('texts', () => {
  const facts = (text: string | Uint8Array) =>
    readAsText(typeof text === 'string' ? new TextEncoder().encode(text) : text, true)
  it('tells encodings and line ends', () => {
    expect(facts('a\nb')).toMatchObject({ encoding: 'Plain ASCII', endings: 'Linux and Mac (LF)' })
    expect(facts('नमस्ते\r\nb')).toMatchObject({ encoding: 'UTF-8', endings: 'Windows (CR LF)' })
    expect(facts('a\r\nb\nc')?.endings).toBe('Mixed')
    expect(facts(bytes('caf\xe9'))?.encoding).toMatch(/1252/)
    expect(facts(bytes('\xff\xfeH\0i\0'))?.start).toBe('Hi')
    expect(facts(bytes('a\0b'))).toBeUndefined()
  })
  it('is not put off by a letter that is cut in half', () => {
    const half = new TextEncoder().encode('नमस्ते').slice(0, 5)
    expect(readAsText(half, false)?.encoding).toBe('UTF-8')
  })
  it('tells what they are', () => {
    const what = (text: string) => kindOfText(facts(text)!, true).label
    expect(what('<?xml version="1.0"?>\n<!-- x --><svg xmlns="x"/>')).toBe('SVG picture')
    expect(what('<!doctype html><p>')).toBe('Web page')
    expect(what('{"a":1}')).toBe('JSON')
    expect(what('{a:1}')).toBe('Text')
  })
})

describe('wrongEnding', () => {
  const png = kindOfBytes(bytes('\x89PNG\r\n\x1a\n'))!
  it('speaks up only when it matters', () => {
    expect(wrongEnding('a.PNG', png)).toBeUndefined()
    expect(wrongEnding('a.jpg', png)).toMatch(/ends in \.jpg.*\.png/)
    expect(wrongEnding('a', png)).toMatch(/no ending/)
    const zip = kindOfZip(['a'])
    for (const own of ['a.cbz', 'a.numbers', 'a.key', 'a.kmz', 'a.dotm'])
      expect(wrongEnding(own, zip), own).toBeUndefined()
    expect(wrongEnding('a.png', zip)).toMatch(/\.zip/)
    expect(wrongEnding('a.docx', zip)).toMatch(/\.zip/)
    const json = { label: 'JSON', family: 'text' as const, endings: ['json'] }
    expect(wrongEnding('composer.lock', json)).toBeUndefined()
    expect(wrongEnding('photo.jpg', json)).toMatch(/\.json/)
    expect(wrongEnding('photo.jpg', { label: 'Text', family: 'text', endings: [] })).toMatch(
      /only text/,
    )
    expect(wrongEnding('notes.xyz', { label: 'Text', family: 'text', endings: [] })).toBeUndefined()
  })
})

it('writes bytes as people read them', () => {
  expect(hexLines(bytes('AB\0'), 16)).toBe(`${'41 42 00'.padEnd(47)}  AB.`)
})
