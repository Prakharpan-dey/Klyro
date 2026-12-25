import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { describe, expect, it } from 'vitest'
import { markdownToPdf, type MarkdownPdfParams } from './markdownToPdf'

const PARAMS: MarkdownPdfParams = { pageSize: 'a4', family: 'helvetica', size: 11, marginMm: 20 }
const MARGIN = (20 * 72) / 25.4

interface Item {
  str: string
  transform: number[]
  width: number
  fontName: string
}

async function make(text: string, params: Partial<MarkdownPdfParams> = {}) {
  const out = await markdownToPdf(
    { text, name: 'notes.md', size: text.length },
    { ...PARAMS, ...params },
  )
  const doc = await getDocument({ data: new Uint8Array(await out.file.arrayBuffer()) }).promise
  const pages = []
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i)
    const items = ((await page.getTextContent()).items as Item[]).filter((item) => item.str.trim())
    pages.push({
      items,
      text: items
        .map((item) => item.str)
        .join(' ')
        .replace(/\s+/g, ' '),
      links: (await page.getAnnotations()) as { url?: string; rect: number[] }[],
    })
  }
  await doc.loadingTask.destroy()
  return { out, pages }
}

/** Nothing may be drawn outside the margins. */
function expectInside(pages: Awaited<ReturnType<typeof make>>['pages'], margin = MARGIN) {
  for (const { items } of pages) {
    for (const { transform, width } of items) {
      expect(transform[4]).toBeGreaterThanOrEqual(margin - 0.5)
      expect(transform[4] + width).toBeLessThanOrEqual(595.28 - margin + 0.5)
      expect(transform[5]).toBeGreaterThanOrEqual(margin - 0.5)
      expect(transform[5]).toBeLessThanOrEqual(841.89 - margin + 0.5)
    }
  }
}

describe('markdownToPdf', () => {
  it('writes every kind of block as text that can be read back', async () => {
    const { out, pages } = await make(
      `# Title

Some **bold**, *slanted*, ~~gone~~ and \`code()\` words<br>here.

- one
  1. inner
- [x] done

> quoted

| Name | Price |
|------|------:|
| Tea  | 3.50  |

---

\`\`\`
let a = 1
\`\`\``,
    )
    expect(pages).toHaveLength(1)
    for (const part of [
      'Title',
      'Some bold , slanted , gone and code() words<br>here.',
      '• one',
      '1. inner',
      'done',
      'quoted',
      'Name Price',
      'Tea 3.50',
      'let a = 1',
    ]) {
      expect(pages[0].text).toContain(part)
    }
    expect(pages[0].text).not.toContain('**')
    expect(out).toMatchObject({ note: '1 pp', warning: undefined })
    expect(out.file.name).toBe('notes.pdf')
  })

  it('puts links where their words are, and leaves out unsafe ones', async () => {
    const { pages } = await make('Go to [the *site*](https://x.org/a_(b)) or [no](javascript:x)')
    const [{ links, items }] = pages
    expect(new Set(links.map((l) => l.url))).toEqual(new Set(['https://x.org/a_(b)']))
    const word = items.find((item) => item.str.includes('site'))!
    const over = links.find(
      ({ rect }) => rect[0] <= word.transform[4] + 0.1 && rect[2] >= word.transform[4] + 1,
    )!
    expect(over.rect[1]).toBeLessThan(word.transform[5])
    expect(over.rect[3]).toBeGreaterThan(word.transform[5])
  })

  it('never strands a heading at the bottom of a page', async () => {
    for (let lines = 34; lines < 46; lines++) {
      const text = `${'line  \n'.repeat(lines)}end\n\n## Heading\n\n### Under it\n\nFollowing text`
      const { pages } = await make(text)
      const page = pages.find((p) => p.text.includes('Heading'))!
      expect(page.text).toContain('Under it Following text')
      expectInside(pages)
    }
  })

  it('repeats the table header on each page and keeps rows whole', async () => {
    const rows = Array.from(
      { length: 90 },
      (_, i) => `| r${i} | ${'words '.repeat(i % 30)}end${i}. |`,
    )
    const { pages } = await make(`| Key | Note |\n|---|---|\n${rows.join('\n')}`)
    expect(pages.length).toBeGreaterThan(2)
    for (const { text } of pages) expect(text.startsWith('Key Note')).toBe(true)
    for (let i = 0; i < 90; i++) {
      const start = pages.findIndex((p) => p.text.includes(`r${i} `))
      expect(pages[start].text).toContain(`end${i}.`)
    }
    expectInside(pages)
  })

  it('carries on a table row that is taller than a page', async () => {
    const { pages } = await make(`| A | B |\n|---|---|\n| x | ${'word '.repeat(3000)}last |`)
    expect(pages.length).toBeGreaterThan(1)
    expect(pages.at(-1)!.text).toMatch(/last$/)
    expectInside(pages)
  })

  it('keeps long code, long words, wide tables and deep lists on the page', async () => {
    const wide = Array.from({ length: 14 }, (_, i) => `column${i}`).join('|')
    const huge = Array.from({ length: 80 }, (_, i) => `c${i}`).join('|')
    const text = [
      '```\n' + 'x'.repeat(400) + '\n' + 'line\n'.repeat(120) + '```',
      'https://x.org/' + 'a'.repeat(300),
      `|${wide}|\n|${'-|'.repeat(14)}`,
      `|${huge}|\n|${'-|'.repeat(80)}`,
      Array.from({ length: 14 }, (_, i) => `${'  '.repeat(i)}- level ${i} ${'w'.repeat(60)}`).join(
        '\n',
      ),
    ].join('\n\n')
    for (const params of [{}, { size: 16, marginMm: 40, family: 'courier' as const }]) {
      const { pages } = await make(text, params)
      expectInside(pages, ((params.marginMm ?? 20) * 72) / 25.4)
      const code = pages
        .flatMap((p) => p.items)
        .filter((item) => /^x+$/.test(item.str))
        .reduce((n, item) => n + item.str.length, 0)
      expect(code).toBe(400)
    }
  })

  it('counts what the fonts cannot draw, and says when pictures were left out', async () => {
    const { out, pages } = await make('Hi 😀 வணக்கம்\n\n![A cat](https://x.org/c.png) “ok” – €5')
    expect(out.warning).toMatch(/^8 characters were left out.*Tamil/)
    expect(out.warning).toMatch(/Pictures are not fetched/)
    expect(pages[0].text).toBe('Hi A cat “ok” – €5')
  })

  it('counts characters in a table once', async () => {
    const { out } = await make('| a |\n|---|\n| 😀b |')
    expect(out.warning).toMatch(/^1 character was/)
  })

  it('draws every character it keeps, control characters aside', async () => {
    const all = Array.from({ length: 0x180 }, (_, i) => String.fromCharCode(i)).join('')
    await expect(make('x\n\n```\n' + all + '\n```')).resolves.toBeTruthy()
  })

  it('refuses text it could only draw as blank pages', async () => {
    await expect(make('# வணக்கம்')).rejects.toThrow(/only Latin and Hindi/)
  })

  it('manages an empty quote, an empty item and an empty table cell', async () => {
    const { pages } = await make(
      '>\n\n-\n- b\n\n| a | b |\n|---|---|\n| | c |\n| d |\n\n#\n\n```\n```',
    )
    expect(pages[0].text).toContain('c')
  })
})
