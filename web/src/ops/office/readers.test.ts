import { describe, expect, it } from 'vitest'
import { readDocxParagraphs } from './docxToPdf'
import { resolveHref, spineOrder } from './epub'
import { decodeHtml, htmlToParagraphs, htmlTitle } from './html'
import { readOdsSheets, readOdtParagraphs } from './odf'
import { rtfToParagraphs } from './rtf'
import { naturalOrder } from '../pdf/convert/fromZip'

/**
 * Each reader turns one container format into paragraphs or sheets. What is
 * worth checking is the part that is easy to get quietly wrong: order, and
 * whether anything is dropped or printed twice.
 */

describe('opendocument text', () => {
  const body = (inner: string) => `<office:text>${inner}</office:text>`

  it('keeps headings and paragraphs in document order', () => {
    const paragraphs = readOdtParagraphs(
      body(
        '<text:h text:outline-level="1">Title</text:h>' +
          '<text:p>First.</text:p>' +
          '<text:h text:outline-level="2">Part two</text:h>' +
          '<text:p>Second.</text:p>',
      ),
    )
    expect(paragraphs.map((p) => [p.style, p.text])).toEqual([
      ['h1', 'Title'],
      ['body', 'First.'],
      ['h2', 'Part two'],
      ['body', 'Second.'],
    ])
  })

  it('reads text that is split across spans', () => {
    const paragraphs = readOdtParagraphs(
      body('<text:p>One <text:span>two</text:span> three</text:p>'),
    )
    expect(paragraphs[0].text).toBe('One two three')
  })

  it('turns space and tab elements into characters', () => {
    const paragraphs = readOdtParagraphs(body('<text:p>a<text:s/>b<text:tab/>c</text:p>'))
    expect(paragraphs[0].text).toBe('a b c')
  })

  it('prints a list item once, not once per nested paragraph', () => {
    const paragraphs = readOdtParagraphs(
      body('<text:list><text:list-item><text:p>Only once</text:p></text:list-item></text:list>'),
    )
    expect(paragraphs).toHaveLength(1)
    expect(paragraphs[0].text).toBe('• Only once')
  })

  it('skips empty paragraphs', () => {
    expect(readOdtParagraphs(body('<text:p></text:p><text:p>  </text:p>'))).toEqual([])
  })
})

describe('opendocument spreadsheets', () => {
  const sheet = (rows: string) =>
    `<table:table table:name="Marks"><table:table-row>${rows}</table:table-row></table:table>`

  it('reads numbers as numbers and text as text', () => {
    const [table] = readOdsSheets(
      sheet(
        '<table:table-cell office:value-type="string"><text:p>Asha</text:p></table:table-cell>' +
          '<table:table-cell office:value-type="float" office:value="92.5"><text:p>92.5</text:p></table:table-cell>',
      ),
    )
    expect(table.name).toBe('Marks')
    expect(table.rows[0]).toEqual(['Asha', 92.5])
  })

  it('keeps the paragraphs of one cell apart', () => {
    const [table] = readOdsSheets(
      sheet(
        '<table:table-cell office:value-type="string"><text:p>first para</text:p><text:p>second para</text:p></table:table-cell>',
      ),
    )
    expect(String(table.rows[0][0]).replace(/\s+/g, ' ')).toBe('first para second para')
  })

  it('expands a repeated cell', () => {
    const [table] = readOdsSheets(
      sheet(
        '<table:table-cell office:value-type="float" office:value="1" table:number-columns-repeated="3"><text:p>1</text:p></table:table-cell>',
      ),
    )
    expect(table.rows[0]).toEqual([1, 1, 1])
  })

  it('does not expand the thousand empty cells ODF pads rows with', () => {
    const [table] = readOdsSheets(
      sheet(
        '<table:table-cell office:value-type="string"><text:p>A</text:p></table:table-cell>' +
          '<table:table-cell table:number-columns-repeated="1024"/>',
      ),
    )
    expect(table.rows[0]).toEqual(['A'])
  })
})

describe('html', () => {
  it('maps block elements to styles', () => {
    const paragraphs = htmlToParagraphs(
      '<h1>Title</h1><p>Body text.</p><h3>Sub</h3><blockquote>Quoted</blockquote>',
    )
    expect(paragraphs.map((p) => p.style)).toEqual(['h1', 'body', 'h3', 'quote'])
  })

  it('bullets list items and does not repeat a nested paragraph', () => {
    const paragraphs = htmlToParagraphs('<ul><li><p>One</p></li><li>Two</li></ul>')
    expect(paragraphs.map((p) => p.text)).toEqual(['• One', '• Two'])
  })

  it('throws away scripts, styles and comments rather than printing them', () => {
    const paragraphs = htmlToParagraphs(
      '<style>p{color:red}</style><script>alert(1)</script><!-- hidden --><p>Kept</p>',
    )
    expect(paragraphs).toHaveLength(1)
    expect(paragraphs[0].text).toBe('Kept')
  })

  it('collapses whitespace outside preformatted blocks', () => {
    expect(htmlToParagraphs('<p>a\n\n   b</p>')[0].text).toBe('a b')
  })

  it('decodes the entities a real page uses', () => {
    expect(decodeHtml('R&amp;D &mdash; caf&eacute;&nbsp;open &#8212; 5&deg;')).toBe(
      'R&D — café open — 5°',
    )
  })

  it('reads the document title', () => {
    expect(htmlTitle('<html><head><title>  My page </title></head></html>')).toBe('My page')
  })
})

describe('rtf', () => {
  it('splits paragraphs on \\par', () => {
    const paragraphs = rtfToParagraphs('{\\rtf1 First line.\\par Second line.\\par}')
    expect(paragraphs.map((p) => p.text)).toEqual(['First line.', 'Second line.'])
  })

  it('tracks bold and italic, and switches them back off', () => {
    const paragraphs = rtfToParagraphs('{\\rtf1 \\b Bold.\\par \\b0 Plain.\\par}')
    expect(paragraphs[0].bold).toBe(true)
    expect(paragraphs[1].bold).toBe(false)
  })

  it('decodes escaped characters and unicode', () => {
    const [para] = rtfToParagraphs("{\\rtf1 100\\'25 caf\\u233  done\\par}")
    expect(para.text).toBe('100% café done')
  })

  it('reads letters given by number without the stand-ins that follow them', () => {
    const text = (rtf: string) => rtfToParagraphs(rtf).map((p) => p.text)
    expect(text("{\\rtf1\\uc1 \\u2361?\\u2367?\\u2344\\'3f\\u2381? ok?\\par}")).toEqual(['हिन् ok?'])
    expect(text('{\\rtf1{\\uc0 \\u2325}{\\uc2 \\u2325xyz}\\par}')).toEqual(['ककz'])
    expect(text('{\\rtf1 \\u-10179?\\u-8704?\\par}')).toEqual(['😀'])
  })

  it('keeps a paragraph whole when its style changes on the way', () => {
    const [mixed, all] = rtfToParagraphs(
      '{\\rtf1 {\\b Name:} {\\i Asha}\\par {\\b All of} {\\b it}\\par}',
    )
    expect(mixed).toEqual({ text: 'Name: Asha', style: 'body', bold: false, italic: false })
    expect(all).toMatchObject({ text: 'All of it', bold: true })
  })

  it('knows the signs and bytes Windows writes', () => {
    const [para] = rtfToParagraphs(
      "{\\rtf1\\ansi\\ansicpg1250 \\ldblquote a\\rdblquote\\~\\emdash  \\'93b\\'94 x\\-y\\par}",
    )
    expect(para.text).toBe('“a” — “b” xy')
  })

  it('skips the font and colour tables instead of printing them', () => {
    const paragraphs = rtfToParagraphs(
      '{\\rtf1{\\fonttbl{\\f0 Times New Roman;}}{\\colortbl;\\red0\\green0\\blue0;}Real text.\\par}',
    )
    expect(paragraphs.map((p) => p.text)).toEqual(['Real text.'])
  })

  it('keeps an escaped brace as a brace', () => {
    expect(rtfToParagraphs('{\\rtf1 a \\{b\\} c\\par}')[0].text).toBe('a {b} c')
  })

  it('turns a page break into its own paragraph', () => {
    const paragraphs = rtfToParagraphs('{\\rtf1 One\\page Two\\par}')
    expect(paragraphs.map((p) => p.style)).toEqual(['body', 'break', 'body'])
  })
})

describe('epub', () => {
  it('resolves chapter paths against the package folder', () => {
    expect(resolveHref('OEBPS/content.opf', 'ch1.xhtml')).toBe('OEBPS/ch1.xhtml')
    expect(resolveHref('OEBPS/content.opf', 'text/ch1.xhtml')).toBe('OEBPS/text/ch1.xhtml')
    expect(resolveHref('OEBPS/pkg/content.opf', '../ch1.xhtml')).toBe('OEBPS/ch1.xhtml')
    expect(resolveHref('content.opf', 'ch1.xhtml')).toBe('ch1.xhtml')
  })

  it('follows the spine rather than the order the manifest lists', () => {
    const packageXml =
      '<package><manifest>' +
      '<item id="c2" href="two.xhtml"/><item id="c1" href="one.xhtml"/>' +
      '<item id="css" href="style.css"/>' +
      '</manifest><spine><itemref idref="c1"/><itemref idref="c2"/></spine></package>'

    expect(spineOrder('OEBPS/content.opf', packageXml)).toEqual([
      'OEBPS/one.xhtml',
      'OEBPS/two.xhtml',
    ])
  })
})

describe('archive ordering', () => {
  it('reads page numbers as numbers', () => {
    const names = ['page10.jpg', 'page2.jpg', 'Page1.jpg']
    expect([...names].sort(naturalOrder)).toEqual(['Page1.jpg', 'page2.jpg', 'page10.jpg'])
  })
})

describe('text that stands inside other text', () => {
  const docx = (inner: string) =>
    readDocxParagraphs(`<w:body>${inner}</w:body>`).map((para) => para.text)
  const run = (text: string) => `<w:r><w:t>${text}</w:t></w:r>`

  it('keeps an inline tag from splitting a word, and lets a block end a line', () => {
    const texts = (html: string) => htmlToParagraphs(html).map((para) => para.text)
    expect(texts('<p>कि<i>ताब</i> wo<b>rd</b> a<br>b</p>')).toEqual(['किताब word a b'])
    expect(texts('<div>one<p>two</p>three</div><section>four</section>')).toEqual([
      'one',
      'two',
      'three',
      'four',
    ])
    expect(texts('<ul><li>a<ul><li>b</li></ul></li></ul>')).toEqual(['• a', '• b'])
    expect(texts('<p>क्&zwnj;ष &frac12; &rarr;</p>')).toEqual(['क्‌ष ½ →'])
    expect(texts('<head/><blockquote><p>q</p></blockquote>x<svg><text>no</text></svg>')).toEqual([
      'q',
      'x',
    ])
  })

  it('reads a Word paragraph whole around a text box, and the box once', () => {
    const box = `<w:txbxContent><w:p>${run('in the box')}</w:p></w:txbxContent>`
    expect(
      docx(
        `<w:p>${run('before')}<w:r><mc:AlternateContent><mc:Choice>${box}</mc:Choice><mc:Fallback>${box}</mc:Fallback></mc:AlternateContent></w:r>${run(' after')}</w:p><w:p>${run('next')}</w:p>`,
      ),
    ).toEqual(['before after', 'in the box', 'next'])
  })

  it('puts a space for a tab and a line break, and leaves hidden text out', () => {
    expect(
      docx(
        '<w:p><w:pPr><w:tabs><w:tab w:val="left"/></w:tabs></w:pPr><w:r><w:t>one</w:t><w:tab/><w:t>two</w:t><w:br/><w:t>three</w:t></w:r><w:r><w:rPr><w:vanish/></w:rPr><w:t>secret</w:t></w:r></w:p>',
      ),
    ).toEqual(['one two three'])
  })

  it('reads an OpenDocument paragraph whole around a note, without comments', () => {
    const texts = readOdtParagraphs(
      '<office:text><text:p>one<text:note><text:note-citation>1</text:note-citation><text:note-body><text:p>first</text:p><text:p>second</text:p></text:note-body></text:note> two<office:annotation><dc:date>2026</dc:date><text:p>comment</text:p></office:annotation> three</text:p><text:list><text:list-item><text:p>a</text:p><text:list><text:list-item><text:p>b</text:p></text:list-item></text:list></text:list-item></text:list><text:p>end</text:p></office:text>',
    ).map((para) => para.text)
    expect(texts).toEqual(['one1 two three', 'first', 'second', '• a', '• b', 'end'])
  })

  it('reads an RTF paragraph whole around a note, and keeps its heading', () => {
    const paragraphs = rtfToParagraphs(
      '{\\rtf1\\pard\\outlinelevel0 Head{\\footnote\\pard one\\par two\\par} line\\par \\pard a\\zwj b {\\v no}{\\deleted no}c\\par}',
    )
    expect(paragraphs.map((para) => [para.style, para.text])).toEqual([
      ['h1', 'Head line'],
      ['body', 'a‍b c'],
    ])
  })

  it('reads the bytes of an RTF by the letters of its font', () => {
    const [para] = rtfToParagraphs(
      "{\\rtf1\\ansicpg1252{\\fonttbl{\\f0 Arial;}{\\f1\\fcharset204 Arial;}{\\f2\\fcharset2 Symbol;}}\\f2\\'b7 \\f1\\'cf\\'f0\\par}",
    )
    expect(para.text).toBe('• Пр')
  })

  it('is not misled by loose or odd markup', () => {
    const texts = (html: string) => htmlToParagraphs(html).map((para) => para.text)
    expect(texts('<!doctype html><title>no</title><h1>Head</h1>')).toEqual(['Head'])
    expect(texts('<p>a</p><img alt="x>y"><p>5 < 6 and 7 > 3')).toEqual(['a', '5 < 6 and 7 > 3'])
    expect(texts("<p title=it's>a<p>b<ul><li>c<li>d</ul>")).toEqual(['a', 'b', '• c', '• d'])
    const start = performance.now()
    expect(htmlToParagraphs('<p>word '.repeat(40_000))).toHaveLength(40_000)
    // tags that never end
    htmlToParagraphs(`<p ${'a="1" b=\'2\' '.repeat(3000)}`)
    htmlToParagraphs('<a b="'.repeat(5000))
    htmlToParagraphs('<a '.repeat(50_000))
    expect(performance.now() - start).toBeLessThan(3000)
  })

  it('follows tracked changes and breaks inside a Word paragraph', () => {
    expect(
      docx(
        `<w:p><w:moveFrom>${run('moved')}</w:moveFrom><w:moveTo>${run('moved')}</w:moveTo><w:r><w:rPr><w:rPrChange><w:rPr><w:vanish/></w:rPr></w:rPrChange></w:rPr><w:t> seen</w:t><w:br w:type="page"/><w:t>after</w:t></w:r></w:p>`,
      ),
    ).toEqual(['moved seen', '', 'after'])
  })

  it('reads the bytes of an RTF two at a time, and those of a Mac', () => {
    const text = (rtf: string) => rtfToParagraphs(rtf)[0].text
    expect(text("{\\rtf1\\ansicpg936 \\'c4\\'e3\\par}")).toBe('你')
    expect(text("{\\rtf1\\mac caf\\'8e\\par}")).toBe('café')
    expect(
      text("{\\rtf1{\\fonttbl{\\f1\\fcharset128 A;}}\\f1\\'93\\'fa\\'96\\'7b\\u8377\\'3f x\\par}"),
    ).toBe('日本₹ x')
  })
})

describe('opendocument styles', () => {
  const read = (body: string, automatic = '', named = '') =>
    readOdtParagraphs(
      `<office:automatic-styles>${automatic}</office:automatic-styles><office:body><office:text>${body}</office:text></office:body>`,
      named,
    ).map((para) => (para.style === 'break' ? '---' : para.text))
  const style = (name: string, attrs: string, inner: string) =>
    `<style:style style:name="${name}" ${attrs}>${inner}</style:style>`
  const hides = '<style:text-properties text:display="none"/>'

  it('starts a new page where the document does', () => {
    const before = style('B', '', '<style:paragraph-properties fo:break-before="page"/>')
    const after = style('A', '', '<style:paragraph-properties fo:break-after="page"/>')
    const child = style('C', 'style:parent-style-name="B"', '')
    const page = style('M', 'style:master-page-name="Landscape"', '')
    const p = (name: string, text: string) => `<text:p text:style-name="${name}">${text}</text:p>`
    expect(
      read(
        p('B', 'one') +
          p('', 'two') +
          p('C', 'three') +
          p('M', 'four') +
          p('A', 'five') +
          p('B', '') +
          p('', 'six') +
          p('A', 'end'),
        before + after + child + page,
      ),
    ).toEqual(['one', 'two', '---', 'three', '---', 'four', 'five', '---', 'six', 'end'])
  })

  it('turns the page for an empty paragraph too, as Word writes it', () => {
    const before = style('B', '', '<style:paragraph-properties fo:break-before="page"/>')
    const body = '<text:p>a</text:p><text:p text:style-name="B"/><text:p>b</text:p>'
    expect(read(body, before)).toEqual(['a', '---', 'b'])
  })

  it('leaves hidden words, paragraphs and sections out', () => {
    expect(
      read(
        '<text:p>a<text:span text:style-name="H">no<text:span text:style-name="X">no</text:span>no</text:span> <text:span text:style-name="X">b</text:span></text:p>' +
          '<text:p text:style-name="N">no</text:p>' +
          '<text:section text:display="none"><text:p>no</text:p></text:section>' +
          '<text:p><text:hidden-text text:is-hidden="true">no</text:hidden-text>c</text:p>' +
          '<text:p>no<text:hidden-paragraph text:is-hidden="true"/></text:p><text:section><text:p>d</text:p></text:section>',
        style('H', '', hides),
        style('N', '', hides),
      ),
    ).toEqual(['a b', 'c', 'd'])
  })

  it('is not caught by styles that name each other', () => {
    const loop =
      style('P', 'style:parent-style-name="Q"', '') + style('Q', 'style:parent-style-name="P"', '')
    expect(read('<text:p text:style-name="P">x</text:p>', loop)).toEqual(['x'])
  })
})
