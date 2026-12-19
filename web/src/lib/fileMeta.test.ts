import { describe, expect, it } from 'vitest'
import { matchesAccept } from './fileMeta'

const file = (name: string, type = '') => new File([new Uint8Array(4)], name, { type })

describe('matchesAccept', () => {
  it('lets the any-file list take anything, typed or not', () => {
    expect(matchesAccept(file('notes.klyro'), ['*/*'])).toBe(true)
    expect(matchesAccept(file('a.pdf', 'application/pdf'), ['*/*'])).toBe(true)
  })

  it('matches wildcards by family only', () => {
    expect(matchesAccept(file('a.png', 'image/png'), ['image/*'])).toBe(true)
    expect(matchesAccept(file('a.mp3', 'audio/mpeg'), ['image/*'])).toBe(false)
  })

  it('falls back to the extension when the type is missing', () => {
    expect(matchesAccept(file('song.mp3'), ['audio/mpeg'])).toBe(true)
    expect(matchesAccept(file('archive.zip'), ['application/zip'])).toBe(true)
    expect(matchesAccept(file('song.mp3'), ['application/zip'])).toBe(false)
  })

  it('takes a picture or clip labelled as generic bytes, by its name', () => {
    expect(matchesAccept(file('scan.bmp', 'application/octet-stream'), ['image/bmp'])).toBe(true)
    expect(matchesAccept(file('pic.avif', 'application/octet-stream'), ['image/avif'])).toBe(true)
    expect(matchesAccept(file('clip.mov', 'application/octet-stream'), ['video/quicktime'])).toBe(
      true,
    )
    expect(matchesAccept(file('notes.txt', 'application/octet-stream'), ['image/png'])).toBe(false)
  })
})
