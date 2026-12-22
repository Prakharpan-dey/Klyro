import { describe, expect, it } from 'vitest'
import { tools } from '@/tools/registry'
import { scoreSearch } from './toolSearch'

function best(query: string): string[] {
  return tools
    .map((t) => ({
      slug: t.slug,
      score: scoreSearch(
        {
          title: t.title,
          section: t.category,
          tags: [t.code, t.slug.replace(/-/g, ' '), t.category, t.group],
          summary: t.summary,
        },
        query,
      ),
    }))
    .filter((r) => r.score > 0)
    .sort((a, b) => b.score - a.score)
    .map((r) => r.slug)
}

describe('command palette ranking', () => {
  it('puts the tool named by the query first', () => {
    expect(best('meme')[0]).toBe('meme-maker')
    expect(best('favicon')[0]).toBe('favicon-generator')
    expect(best('blur')[0]).toBe('image-blur')
    expect(best('base64')[0]).toBe('image-base64')
    expect(best('dpi')[0]).toBe('image-dpi')
    expect(best('gif').slice(0, 2).sort()).toEqual(['gif-frames', 'gif-maker'])
    expect(best('compress pdf')[0]).toBe('pdf-compress')
    expect(best('merge')[0]).toBe('pdf-merge')
    expect(best('merge csv')[0]).toBe('csv-merge')
    expect(best('split')[0]).toBe('pdf-split')
    expect(best('split csv')[0]).toBe('csv-split')
    expect(best('bookmarks')[0]).toBe('pdf-bookmarks')
    expect(best('markdown')[0]).toBe('markdown-to-pdf')
    expect(best('deskew')[0]).toBe('pdf-deskew')
    expect(best('odd even')[0]).toBe('pdf-odd-even')
    expect(best('permissions')[0]).toBe('pdf-permissions')
    expect(best('attachments')[0]).toBe('pdf-attachments')
  })

  it('a section name brings that section forward', () => {
    const top = best('audio').slice(0, 5)
    expect(top.every((slug) => slug.startsWith('audio-') || slug === 'voice-recorder')).toBe(true)
  })

  it('needs every word, not scattered letters', () => {
    expect(scoreSearch({ title: 'Merge', summary: 'Join PDFs into one file' }, 'meme')).toBe(0)
    expect(scoreSearch({ title: 'Compress', tags: ['pdf'] }, 'compress pdf')).toBeGreaterThan(0)
    expect(scoreSearch({ title: 'Compress', tags: ['image'] }, 'compress pdf')).toBe(0)
  })

  it('ranks a title start above a summary mention', () => {
    const title = scoreSearch({ title: 'Audio Trim', summary: 'Cut a clip' }, 'audio')
    const summary = scoreSearch({ title: 'Video Audio', summary: 'Pull the audio out' }, 'audio')
    const mention = scoreSearch({ title: 'Mute', summary: 'Drop the audio track' }, 'audio')
    expect(title).toBeGreaterThan(summary)
    expect(summary).toBeGreaterThan(mention)
  })

  it('an empty query keeps everything', () => {
    expect(scoreSearch({ title: 'Anything' }, '  ')).toBe(1)
  })
})
