import { describe, expect, it } from 'vitest'
import { categoryLabel, tools } from '@/tools/registry'
import { scoreSearch, searchTool } from './toolSearch'

function best(query: string): string[] {
  return tools
    .map((t) => ({
      slug: t.slug,
      score: searchTool(t, categoryLabel[t.category], query),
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
    expect(best('base64')[0]).toBe('base64')
    expect(best('image to base64')[0]).toBe('image-base64')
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

  it.each([
    ['diff', 'diff-checker'],
    ['compare text', 'diff-checker'],
    ['url decoder', 'url-encode'],
    ['hex to decimal', 'number-base'],
    ['binary to text', 'text-to-binary'],
    ['minify css', 'css-formatter'],
    ['sql beautifier', 'sql-formatter'],
    ['decode jwt', 'jwt-decoder'],
    ['curl to python', 'curl-converter'],
    ['404', 'http-status'],
    ['guid', 'uuid-generator'],
    ['sha256', 'text-hash'],
    ['ssh key', 'key-generator'],
    ['api key', 'random-string'],
    ['epoch', 'timestamp-converter'],
    ['cidr', 'subnet-calculator'],
    ['file hash', 'file-hash'],
    ['encrypt file', 'file-encrypt'],
    ['yaml to json', 'yaml-json'],
    ['json to yaml', 'yaml-json'],
    ['csv to json', 'csv-to-json'],
    ['json to csv', 'json-to-csv'],
    ['pdf to word', 'pdf-to-docx'],
    ['word to pdf', 'docx-to-pdf'],
    ['validate json', 'json-formatter'],
    ['minify json', 'json-formatter'],
    ['json diff', 'json-compare'],
    ['csv diff', 'csv-compare'],
    ['dedupe', 'csv-duplicates'],
    ['combine csv', 'csv-merge'],
    ['delete column', 'csv-columns'],
    ['graph', 'csv-chart'],
    ['fake data', 'sample-data'],
    ['generate data', 'sample-data'],
    ['jpg to pdf', 'images-to-pdf'],
    ['pdf to jpg', 'pdf-to-images'],
    ['pdf to csv', 'pdf-to-excel'],
    ['xlsx to csv', 'excel-to-csv'],
    ['csv to pdf', 'csv-to-pdf'],
    ['median', 'csv-analyzer'],
    ['pretty print', 'json-formatter'],
    ['validate schema', 'json-schema'],
    ['mp4 to mp3', 'video-to-mp3'],
    ['mp3 cutter', 'audio-trim'],
    ['passport photo', 'image-resize'],
  ])('finds %j', (query, slug) => {
    expect(best(query)[0]).toBe(slug)
  })

  it.each(['tsv', 'jsonl'])('finds something for %j', (query) => {
    expect(best(query).length).toBeGreaterThan(2)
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
