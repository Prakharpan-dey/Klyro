import { describe, expect, it } from 'vitest'
import { blocksHtml, blocksOf, bodySize, linesOf } from './toHtml'

const piece = (str: string, x: number, y: number, height = 10, width = str.length * 5) => ({
  str,
  x,
  y,
  width,
  height,
})

describe('PDF to HTML', () => {
  it('is not misled by large bullets, and counts lists', () => {
    const row = (sign: string, text: string, y: number) => [
      piece(sign, 50, y, 14, 6),
      piece(text, 70, y),
    ]
    const lines = linesOf([
      piece('Words of the usual size, and enough of them', 50, 760),
      ...row('•', 'first', 700),
      ...row('•', 'second', 688),
      ...row('1.', 'one', 660),
      ...row('2.', 'two', 648),
      piece('1999. A year', 50, 600),
    ])
    const html = blocksHtml(blocksOf(lines, bodySize(lines)))
    expect(html).toContain(
      '<ul>\n<li>first</li>\n<li>second</li>\n</ul>\n<ol>\n<li>one</li>\n<li>two</li>\n</ol>',
    )
    expect(html).toContain('<p>1999. A year</p>')
  })
  it('puts paragraphs of two columns together', () => {
    const words = 'x'.repeat(40)
    const lines = [50, 320].flatMap((x) =>
      [700, 688, 676].map((y) => ({ text: words, x, y, right: x + 200, size: 10 })),
    )
    expect(blocksOf(lines, 10).map(({ text }) => text.length)).toEqual([122, 122])
  })
  it('puts pieces on a line together', () => {
    const lines = linesOf([
      piece('Hel', 50, 700),
      piece('lo', 65, 700),
      piece('world', 80, 700.5),
      piece('Next', 50, 688),
    ])
    expect(lines.map(({ text }) => text)).toEqual(['Hello world', 'Next'])
  })
  it('makes paragraphs, headings and lists', () => {
    const long = 'x'.repeat(80)
    const lines = linesOf([
      piece('A title', 50, 760, 22),
      piece(long, 50, 700),
      piece(`${long.slice(1)}-`, 50, 688),
      piece('goes on.', 50, 676),
      piece('New one', 50, 664),
      piece('• first', 50, 640),
      piece('• second <b>', 50, 628),
    ])
    const blocks = blocksOf(lines, bodySize(lines))
    expect(blocks.map(({ tag }) => tag)).toEqual(['h1', 'p', 'p', 'li', 'li'])
    expect(blocks[1].text).toBe(`${long} ${long.slice(1)}goes on.`)
    expect(blocksHtml(blocks)).toContain('<ul>\n<li>first</li>\n<li>second &lt;b&gt;</li>\n</ul>')
  })
})
