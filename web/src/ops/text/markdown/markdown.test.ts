import { describe, expect, it } from 'vitest'
import { htmlToBlocks } from '../html/toBlocks'
import { htmlToText } from '../html/toText'
import { formatMarkdown } from './format'
import { headingIds, parseRich, splitFrontMatter, webAddress } from './parse'
import { markdownTable } from './table'
import { markdownToHtml, runs } from './toHtml'
import { tableOfContents } from './toc'
import { writeBlocks } from './write'

const html = (text: string, given = {}) =>
  markdownToHtml(text, { page: false, ids: false, html: true, ...given }).text
const toMarkdown = (page: string, pictures = true) =>
  writeBlocks(htmlToBlocks(page, { pictures }), { bullet: '-', emphasis: '*' })

describe('Markdown to HTML', () => {
  it.each([
    ['# Hi *there*', '<h1>Hi <em>there</em></h1>\n'],
    ['**a *b* c** ~~d~~', '<p><strong>a <em>b</em> c</strong> <del>d</del></p>\n'],
    [
      '[a](/x "t") ![p](i.png)',
      '<p><a href="/x" title="t">a</a> <img src="i.png" alt="p" /></p>\n',
    ],
    ['[![p](i.png)](/x)', '<p><a href="/x"><img src="i.png" alt="p" /></a></p>\n'],
    ['a  \nb\nc', '<p>a<br />\nb\nc</p>\n'],
    ['```js\n<a>\n```', '<pre><code class="language-js">&lt;a&gt;\n</code></pre>\n'],
    [
      '- [x] a\n- [ ] b',
      '<ul>\n<li><input type="checkbox" disabled="" checked="" /> a</li>\n<li><input type="checkbox" disabled="" /> b</li>\n</ul>\n',
    ],
    [
      '| a | b |\n|:-:|--:|\n| 1 | 2 |',
      '<table>\n<thead>\n<tr>\n<th style="text-align: center">a</th>\n<th style="text-align: right">b</th>\n</tr>\n</thead>\n<tbody>\n<tr>\n<td style="text-align: center">1</td>\n<td style="text-align: right">2</td>\n</tr>\n</tbody>\n</table>\n',
    ],
    [
      'a <kbd>x</kbd>\n\n<details>\n<b>y</b>\n</details>',
      '<p>a <kbd>x</kbd></p>\n<details>\n<b>y</b>\n</details>\n',
    ],
    ['[a][r]\n\n[r]: /u "T"', '<p><a href="/u" title="T">a</a></p>\n'],
    ['&hearts; &copy; &nosuch;', '<p>♥ © &amp;nosuch;</p>\n'],
  ])('%j', (text, wanted) => expect(html(text)).toBe(wanted))

  it('can show the HTML in it as text', () => {
    expect(html('a <b>x</b>\n\n<div>y</div>', { html: false })).toBe(
      '<p>a &lt;b&gt;x&lt;/b&gt;</p>\n<pre><code>&lt;div&gt;y&lt;/div&gt;\n</code></pre>\n',
    )
  })
  it('makes no link that could run something', () => {
    for (const bad of [
      'javascript:alert(1)',
      'JaVaScRiPt:x',
      '&#106;avascript:x',
      'java&#10;script:x',
      '&#1;javascript:x',
      'vbscript:x',
      'data:text/html,x',
      'jav&Tab;ascript:x',
    ]) {
      const made = html(`[a](${bad}) ![b](${bad}) <${bad}>\n\n[c][r]\n\n[r]: ${bad}`, {
        html: false,
      })
      expect(made, bad).not.toMatch(/(?:href|src)="(?!")[^"]*(?:script|data):?/i)
    }
    expect(html('[a](x"onclick="y)')).not.toContain('"onclick')
    expect(webAddress('../a b/ü.md#x')).toBe('../a%20b/%C3%BC.md#x')
  })
  it('makes a whole page, named after its first heading', () => {
    const { text, notes } = markdownToHtml('---\ntitle: x\n---\n# A & B\n\ntext', {
      page: true,
      ids: true,
      html: true,
    })
    expect(text).toContain('<title>A &amp; B</title>')
    expect(text).toContain('<h1 id="a--b">')
    expect(text).not.toContain('title: x')
    expect(notes).toHaveLength(1)
    expect(runs('<img src=x onerror=y>')).toBe(true)
  })
  it('is quick with text made to be slow', () => {
    for (const part of [
      '<',
      '<a ',
      '<a b=',
      '[',
      '![',
      '[a](',
      '*a ',
      '<!--',
      '&',
      '`',
      '[a]: ',
      '> ',
      '- ',
      '<a href="',
      '\n',
      '|',
      '~~',
      '[a][',
      '<div>\n',
    ]) {
      const text = part.repeat(60_000 / part.length)
      const start = performance.now()
      html(text)
      expect(performance.now() - start, part).toBeLessThan(4000)
    }
  })
})

describe('HTML to Markdown', () => {
  it.each([
    [
      '<h2><b>Title</b></h2><p>One  <b>bold </b>word<br>next</p>',
      '## Title\n\nOne **bold** word\\\nnext',
    ],
    ['<ul><li>a<ul><li>b</li></ul></li><li>c</ul>', '- a\n  - b\n- c'],
    ['<ol start=3><li><p>a</p><p>b</p></li><li>c</li></ol>', '3. a\n\n   b\n\n4. c'],
    [
      '<a href="https://x.org/">https://x.org/</a> <a href="/y" title=\'a "q"\'>y</a>',
      '<https://x.org/> [y](/y "a \\"q\\"")',
    ],
    ['<pre><code class="language-py">a = 1\n\nb</code></pre>', '```py\na = 1\n\nb\n```'],
    [
      '<table><tr><th>A<th>B<tr><td>1|2<td><b>x</b></table>',
      '| A    | B     |\n| ---- | ----- |\n| 1\\|2 | **x** |',
    ],
    ['<blockquote><p>a</p><p>b</p></blockquote>', '> a\n>\n> b'],
    [
      '1. not a list<br># nor this<br>* or * this_one_ a*b',
      '1\\. not a list\\\n\\# nor this\\\n\\* or \\* this_one\\_ a\\*b',
    ],
    [
      '<b style="font-weight:normal"><span style="font-weight:700">Docs</span> <span style="font-style:italic">x</span></b>',
      '**Docs** *x*',
    ],
    ['<b>a</b><b>b</b> <i>c</i>d', '**ab** *c*d'],
    ['x<b>(y)</b>z', 'x<strong>(y)</strong>z'],
    ['<script>alert(1)</script><style>p{}</style><p hidden>no</p><p>yes</p>', 'yes'],
    ['<head><title>T</title><p>Seen</p>', 'Seen'],
    ['<img src="a.png" alt="A"><img src="data:image/png;base64,AAAA">', '![A](a.png)'],
    ['<a href="javascript:alert(1)">x</a>', 'x'],
    ['&lt;b&gt; &amp;amp; ~~x~~ [a](b)', '\\<b> \\&amp; \\~\\~x\\~\\~ \\[a](b)'],
  ])('%s', (page, wanted) => expect(toMarkdown(page)).toBe(wanted))

  it('comes back the same through HTML', () => {
    const text = [
      '# Title',
      'Some *words* and **more**, `code`, a [link](https://x.org) and ![pic](a.png "T").',
      '1. one\n2. two\n   - deep\n\n     ```js\n     x()\n     ```',
      '> quote\n>\n> - in it',
      '---',
      '| a | b |\n|---|:-:|\n| 1 | *2* |',
      '- [x] done\n- [ ] not',
      'Line\\\nbreak ~~gone~~ नमस्ते',
    ].join('\n\n')
    const once = html(text)
    expect(html(toMarkdown(once))).toBe(once)
  })
})

describe('HTML to text', () => {
  const text = (page: string, given = {}) =>
    htmlToText(page, { links: true, lists: true, pictures: false, ...given })
  it.each([
    ['<p>One   two\n three</p><p>Four<br>five</p>', 'One two three\n\nFour\nfive\n'],
    ['<ul><li>a<ul><li>b</ul><li>c</ul>', '- a\n  - b\n- c\n'],
    ['<ol start=9><li>a<li>b</ol>', '9. a\n10. b\n'],
    [
      '<a href="https://x.org">X</a> <a href="https://y.org/">y.org</a> <a href="mailto:a@b.c">a@b.c</a>',
      'X (https://x.org) y.org a@b.c\n',
    ],
    ['<table><tr><td>a<td>b<tr><td>c<td>d</table>', 'a\tb\nc\td\n'],
    ['<pre>  a\n    b</pre>', '  a\n    b\n'],
    ['a<b>b</b>c &amp; &nbsp;d', 'abc &  d\n'],
    ['<style>x</style><script>y</script><!-- z -->', ''],
    ['a < b and c > d', 'a < b and c > d\n'],
    ['<p>a<div>b</div>c', 'a\n\nb\nc\n'],
  ])('%s', (page, wanted) => expect(text(page)).toBe(wanted))
  it('can leave out links and bullets, and name pictures', () => {
    expect(
      text('<ul><li><a href="https://x.org">X</a><img alt="P" src=p></ul>', {
        links: false,
        lists: false,
        pictures: true,
      }),
    ).toBe('X [P]\n')
  })
  it('is quick with text made to be slow', () => {
    for (const part of [
      '<',
      '<b>',
      '<a b="',
      '<p>',
      '<li>',
      '<table><tr><td>',
      '<!--',
      '&',
      '<b x',
      '<div><p>',
      '</p>',
      '<a href=x>',
      '<script>',
    ]) {
      const start = performance.now()
      const page = part.repeat(200_000 / part.length)
      text(page)
      toMarkdown(page)
      expect(performance.now() - start, part).toBeLessThan(5000)
    }
  })
})

describe('table of contents', () => {
  const toc = (text: string, given = {}) =>
    tableOfContents(text, { from: 1, to: 6, numbered: false, place: false, ...given }).text
  it('links as GitHub does', () => {
    const idOf = headingIds()
    expect(
      ['Hello, World!', 'Hello World', 'hello world', 'नमस्ते दुनिया', 'a_b & c', 'Hello World-1'].map(
        idOf,
      ),
    ).toEqual([
      'hello-world',
      'hello-world-1',
      'hello-world-2',
      'नमस्ते-दुनिया',
      'a_b--c',
      'hello-world-1-1',
    ])
  })
  it('nests without gaps', () => {
    expect(toc('## A\n#### B\n## C\n# D\n```\n# no\n```')).toBe(
      '- [A](#a)\n  - [B](#b)\n- [C](#c)\n- [D](#d)\n'.replace('- [C]', '- [C]'),
    )
    expect(toc('# T\n## A\n## A\n### `x` *y*', { from: 2, to: 3, numbered: true })).toBe(
      '1. [A](#a)\n2. [A](#a-1)\n   1. [`x` *y*](#x-y)\n',
    )
  })
  it('goes under the title, and is replaced the next time', () => {
    const text = '# T\r\n\r\nwords\r\n\r\n## A\r\n'
    const once = toc(text, { from: 2, place: true })
    expect(once).toBe(
      '# T\r\n\r\n<!-- toc -->\r\n\r\n- [A](#a)\r\n\r\n<!-- tocstop -->\r\n\r\nwords\r\n\r\n## A\r\n',
    )
    expect(toc(once, { from: 2, place: true })).toBe(once)
    expect(toc('x\n\n<!-- toc -->\n\n# A $&', { place: true })).toBe(
      'x\n\n<!-- toc -->\n\n- [A $&](#a-)\n\n<!-- tocstop -->\n\n# A $&',
    )
  })
  it('says so when there are no headings', () => {
    expect(
      tableOfContents('x', { from: 1, to: 6, numbered: false, place: false }).notes[0],
    ).toMatch(/no headings/)
  })
})

describe('Markdown tables', () => {
  const table = (text: string, given = {}) =>
    markdownTable(text, { align: 'keep', heading: true, ...given }).text
  it('makes one from a spreadsheet or CSV', () => {
    expect(table('Item\tPrice\nPen | red\t4\n"Two\nlines"\t12')).toBe(
      '| Item         | Price |\n| ------------ | ----: |\n| Pen \\| red   |     4 |\n| Two<br>lines |    12 |\n',
    )
    expect(table('a,b\n*x*,_y', { heading: false, align: 'center' })).toBe(
      '| Column 1 | Column 2 |\n| :------: | :------: |\n|    a     |    b     |\n|  \\*x\\*   |    _y    |\n',
    )
  })
  it('lines up tables in a text and nothing else', () => {
    const text = 'Hi | there\n\n|a|b|\n|-|:-:|\n|long cell|`x\\|y`|\n\n```\n|a|b|\n|-|-|\n```\n'
    expect(table(text)).toBe(
      'Hi | there\n\n| a         |   b    |\n| --------- | :----: |\n| long cell | `x\\|y` |\n\n```\n|a|b|\n|-|-|\n```\n',
    )
    expect(table(table(text))).toBe(table(text))
  })
  it('refuses nothing at all', () => expect(() => table('  \n')).toThrow(/no table/))
})

describe('front matter and formatting', () => {
  it('knows settings from a rule', () => {
    expect(splitFrontMatter('---\na: 1\n---\nx').body).toBe('x')
    expect(splitFrontMatter('---\nwords\n---\nx').front).toBe('')
    expect(splitFrontMatter('x\n---\na: 1\n---\n').front).toBe('')
  })
  it('tidies, and leaves code alone', async () => {
    const made = await formatMarkdown('# Title\n* a\n* b\n\n```js\nx( )\n```\n', {
      wrap: 'preserve',
      width: 80,
    })
    expect(made).toBe('# Title\n\n- a\n- b\n\n```js\nx( )\n```\n')
    expect(await formatMarkdown('a\r\nb\r\n', { wrap: 'never', width: 80 })).toBe('a b\r\n')
  })
  it('reads headings with their line', () => {
    expect(parseRich('a\n\n# b\n\nc\n===').map((b) => ('line' in b ? b.line : -1))).toEqual([
      -1, 2, 4,
    ])
  })
})
