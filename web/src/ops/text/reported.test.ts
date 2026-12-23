import { describe, expect, it } from 'vitest'
import { detect } from './find/detect'
import { REDACT_KINDS, redactText, type RedactKind, type RedactOptions } from './find/redact'
import { htmlToBlocks } from './html/toBlocks'
import { htmlToText } from './html/toText'
import { numberLines, type NumberOptions } from './lines/number'
import { numberInLine, sortLines } from './lines/sort'
import { markdownTable } from './markdown/table'
import { markdownToHtml } from './markdown/toHtml'
import { tableOfContents } from './markdown/toc'
import { writeBlocks } from './markdown/write'

/** Faults that were found by hand, each kept from coming back. */

const usual: RedactKind[] = ['email', 'phone', 'card', 'id', 'ip']
const redact = (text: string, given: Partial<RedactOptions> = {}, stem = '', id = '') =>
  redactText(
    text,
    { words: '', kinds: usual, style: 'label', own: '', keep: [], ...given },
    { stem, id },
  )

describe('numbers that must not be left in', () => {
  it.each([
    ['a table', 'Asha,9876543210,25', 'Asha,[PHONE 1],25'],
    ['a table with +91', '+91 98765 43211,31', '[PHONE 1],31'],
    ['settings', 'phone=9876543210', 'phone=[PHONE 1]'],
    ['two with a slash', '9876543210/9876543211', '[PHONE 1]/[PHONE 2]'],
    ['Chinese right before', '致电13812345678', '致电[PHONE 1]'],
    ['right after a date', '23/12/2026 98765 43210', '23/12/2026 [PHONE 1]'],
    ['two in a row', '98765 43210 98765 43211', '[PHONE 1] [PHONE 2]'],
    ['a number sign', '#9876543210', '#[PHONE 1]'],
    ['commas', '9876543210,9876543211', '[PHONE 1],[PHONE 2]'],
    ['Hindi digits', '९८७६५ ४३२१०', '[PHONE 1]'],
    ['Arabic digits', '٩٨٧٦٥٤٣٢١٠', '[PHONE 1]'],
    ['a hidden sign', '98765\u200b43210', '[PHONE 1]'],
    [
      'an email in a link',
      'https://x.com/u?email=asha@example.com',
      'https://x.com/u?email=[EMAIL 1]',
    ],
    ['a phone in a link', 'https://wa.me/919876543210', 'https://wa.me/[PHONE 1]'],
    ['an address with its port', '10.0.0.5:443', '[IP 1]:443'],
    ['a card with its date', '4111 1111 1111 1111 12/27', '[CARD 1] 12/27'],
    ['a card with other spaces', '4111\u00a01111\u00a01111\u00a01111', '[CARD 1]'],
    ['a card with two spaces', '4111  1111  1111  1111', '[CARD 1]'],
    ['a card with dots', '4111.1111.1111.1111', '[CARD 1]'],
    ['a card over a line end', '4111 1111\n1111 1111', '[CARD 1]'],
    ['a card after four other digits', '(555) 010-9999 4111 1111 1111 1111', '[PHONE 1] [CARD 1]'],
    ['two cards', '4111 1111 1111 1111 5500 0000 0000 0004', '[CARD 1] [CARD 2]'],
    ['a card in Hindi digits', '४१११ ११११ ११११ ११११', '[CARD 1]'],
    ['an ID before a phone', '2345 6789 0123 98765 43210', '[ID 1] [PHONE 1]'],
    ['brackets', '(9876543210) (98765 43210 after 6)', '([PHONE 1]) ([PHONE 1] after 6)'],
    ['an amount before it', '₹500 98765 43210', '₹500 [PHONE 1]'],
    [
      'an email with something after it',
      'asha@example.com-old asha@example.com_bak',
      '[EMAIL 1]-old [EMAIL 1]_bak',
    ],
    ['an email in an address', 'asha%40example.com', '[EMAIL 1]'],
    ['a phone over a line end', '98765\n43210', '[PHONE 1]'],
    ['a phone before a year', '13812345678 2026年', '[PHONE 1] 2026年'],
    ['Aadhaar', 'no. 2345-6789-0123.', 'no. [ID 1].'],
    ['an email after Chinese', '邮箱zhang@example.cn', '邮箱[EMAIL 1]'],
  ])('%s', (_, text, wanted) => expect(redact(text).text).toBe(wanted))

  it('takes everything with every kind on', () => {
    const kinds = REDACT_KINDS.map(({ value }) => value)
    const text = '10.0.0.5:443, 9876543210, 4111 1111 1111 1111, 2026-12-23, 7'
    expect(redact(text, { kinds }).text).toBe(
      '[IP 1]:[NUMBER 1], [PHONE 1], [CARD 1], [DATE 1], [NUMBER 2]',
    )
  })
  it.each([
    '3.14159265',
    '28.6139 77.2090',
    '1 250 000',
    '1234567.89',
    'Invoice 2026-000123',
    '2026 12 23',
    'scores 12 15 18 21',
    '2019 2020 2021',
    '2026-12-23 10:30',
    '1,250,000',
    '42\t2026\t317',
    '100 200 300 400',
    '0800-1700',
    '1500-2000 kcal',
    '1200.50 3400.75',
    'ISBN 978-3-16-148410-0',
    '1700000000',
    '1000 2000 3000 4000',
  ])('leaves %s', (text) => expect(redact(text).text).toBe(text))
  it('says so when a long number stays', () => {
    expect(redact('case 123456789').notes.join()).toContain('123456789')
    expect(redact('case 1234').notes).toEqual([])
  })
})

describe('names that must not be left in', () => {
  const name = (words: string, text: string) => redact(text, { words, kinds: [] })
  it.each([
    ['Asha Rao', 'asha_rao asharao #AshaRao ASHA-RAO Rao Asha Asha%20Rao Ａｓｈａ　Ｒａｏ'],
    ['José Díaz', 'Jose Diaz JOSÉ DÍAZ Jos\\u00e9 D\\u00edaz Jose\u0301 Di\u0301az'],
    ["O'Neil", 'O‘Neil OʼNeil O’NEIL O Neil ONeil'],
    ['Anne-Marie', 'Anne Marie Anne‑Marie annemarie'],
    ['Straße', 'STRASSE strasse'],
    ['فرح محمد', 'فَرَح مُحَمَّد'],
    ['\u095erhan', '\u092b\u093crhan'],
    ['फ़रहान', 'फ\u093cरहान \u095eरहान'],
    ['Nguyễn', 'Nguye\u0302\u0303n Nguyê\u0303n'],
  ])('%s', (words, text) => {
    const made = name(words, text).text
    expect(made.replace(/\[NAME 1\]|[#\s]/g, '')).toBe('')
  })
  it('leaves ordinary words that only have the letters of a name', () => {
    const text = 'This is a test. She sat in a chair, as he left us her book, nor a pen.'
    expect(name('Isa\nIna\nAshe\nUsher\nNora', text).text).toBe(text)
    expect(name('Asha Rao', 'met Rao. Asha left').text).toBe('met Rao. Asha left')
    expect(name('A. Rao', 'A. Rao and A Rao').text).toBe('[NAME 1] and [NAME 1]')
  })
  it('leaves the cells and rows of a table where they are', () => {
    expect(name('Asha Rao', '1,Asha\nRao,2\nAsha,Rao,3\n"Rao","Asha"').text).toBe(
      '1,[NAME 1]\n[NAME 1],2\n[NAME 1],[NAME 1],3\n"[NAME 1]","[NAME 1]"',
    )
  })
  it('takes signs that belong to a name', () => {
    expect(name('C++', 'C++, c++ and C#').text).toBe('[NAME 1], [NAME 1] and C#')
  })
  it('does not cry wolf', () => {
    expect(
      redact('Asha Rao came on 23/12/2026 for 5 000 000 or 1234567.89', {
        words: 'Asha Rao\nAsha\nRao',
      }).notes,
    ).toEqual([])
  })
  it('finds a name inside a sentence without spaces', () => {
    expect(name('李雷\n田中', '我是李雷的朋友。田中さんです').text).toBe(
      '我是[NAME 1]的朋友。[NAME 2]さんです',
    )
  })
  it('does not hang on wide gaps, or on long lists', () => {
    const start = performance.now()
    name('Asha Rao', `Asha${' '.repeat(5000)}Delhi `.repeat(50))
    const many = Array.from({ length: 5000 }, (_, i) => `Person${i} Family${i}`)
    const made = name(many.join('\n'), many.join(' met ')).text
    expect(made).not.toMatch(/Person|Family/)
    expect(performance.now() - start).toBeLessThan(4000)
  })
  it('keeps nothing that was unticked in another file', () => {
    const first = redact('Asha Rao', { words: 'Asha Rao' }, '', 'one.txt')
    const keep = [first.finds[0].key]
    expect(redact('Asha Rao', { words: 'Asha Rao', keep }, '', 'one.txt').text).toBe('Asha Rao')
    expect(redact('Asha Rao', { words: 'Asha Rao', keep }, '', 'two.txt').text).toBe('[NAME 1]')
  })
  it('cleans the name of the file as well', () => {
    const stem = (file: string, words = '') => redact('', { words }, file).stem
    expect(stem('asha@example.com')).toBe('EMAIL 1')
    expect(stem('Jose\u0301 Di\u0301az 9876543210', 'José Díaz')).toBe('NAME 1 PHONE 1')
    expect(stem('Rao, Asha+letter', 'Asha Rao')).toBe('NAME 1+letter')
    expect(stem('final-al', 'Al')).toBe('final-NAME 1')
  })
  it('says which names are not there at all', () => {
    expect(name('Ben\nCara', 'Ben is here').notes.join()).toContain('not in this text: Cara')
  })
})

describe('other finds', () => {
  const find = (kind: 'date' | 'phone' | 'link' | 'number' | 'ip', text: string) =>
    detect(text, [kind]).map((each) => each.text)
  it('knows more ways to write a date', () => {
    expect(
      find(
        'date',
        '१५/०८/२०२६, 24. Dezember 2026, 14 juillet 2026, 1er mai 2026, 3 de enero de 2026',
      ),
    ).toEqual([
      '१५/०८/२०२६',
      '24. Dezember 2026',
      '14 juillet 2026',
      '1er mai 2026',
      '3 de enero de 2026',
    ])
    expect(find('phone', '१५/०८/२०२६')).toEqual([])
  })
  it('finds links and phones next to Chinese', () => {
    expect(find('link', '看https://example.com/a吧')).toEqual(['https://example.com/a'])
    expect(find('ip', '10.0.0.5:443')).toEqual(['10.0.0.5'])
    expect(find('number', '1200.50\t1300.75, 1200.50 1300.75, -4 1.5e3 Temp -4')).toEqual([
      '1200.50',
      '1300.75',
      '1200.50',
      '1300.75',
      '-4',
      '1.5e3',
      '-4',
    ])
    expect(find('phone', 'Total: 1200.50 1300.75 1400.00 31/31/2025')).toEqual([])
    expect(find('number', '10.0.0.5:443 and 1.234,56')).toEqual(['443', '1.234,56'])
  })
  it('sorts by the year and the comma people meant', () => {
    const options = {
      by: 'date',
      backwards: false,
      codes: false,
      heading: false,
      seed: 0,
      dayFirst: true,
    } as const
    expect(sortLines(['3 Mar 26 9:00 pm', '1 Jan 2025'], options).lines[0]).toBe('1 Jan 2025')
    expect(['3,5', '१२', '1,250', '12,50,000'].map(numberInLine)).toEqual([3.5, 12, 1250, 1250000])
  })
})

describe('taking numbers off lines', () => {
  const options: NumberOptions = {
    back: false,
    numbers: true,
    start: 1,
    step: 1,
    pad: false,
    between: '. ',
    before: '',
    after: '',
    skipBlank: true,
  }
  const off = (lines: string[]) => numberLines(lines, { ...options, back: true })
  it('gives back what was there, indent and all', () => {
    const lines = ['def f():', '    return 1', '', '\tx']
    for (const between of ['. ', ') ', ': ', ' - ', '\t', ' ']) {
      expect(off(numberLines(lines, { ...options, between }))).toEqual(lines)
    }
  })
  it('leaves numbers that belong to the line', () => {
    const lines = ['3 apples', '1.5 kg rice', '2026 was good', 'I. Newton']
    expect(off(lines)).toEqual(lines)
  })
})

const toMarkdown = (page: string) =>
  writeBlocks(htmlToBlocks(page, { pictures: true }), { bullet: '-', emphasis: '*' })
const toText = (page: string) => htmlToText(page, { links: false, lists: true, pictures: false })

describe('pages', () => {
  const table =
    '<table><tr><th>Land<th>City<th>M<tr><td rowspan=2>India<td>Delhi<td>32<tr><td>Mumbai<td>21</table>'
  it('keeps cells under their heading', () => {
    expect(toMarkdown(table).split('\n').at(-1)).toBe('| India | Mumbai | 21  |')
    expect(toText(table)).toBe('Land\tCity\tM\nIndia\tDelhi\t32\nIndia\tMumbai\t21\n')
    expect(toText('<table><tr><td><p>a</p><p>b</p><td><p>c</p></table>')).toBe('a b\tc\n')
  })
  it('loses no words, whatever is broken', () => {
    expect(toText('<table>Prices <tr><td>a<td>b</table>')).toBe('Prices\na\tb\n')
    expect(toMarkdown('<table>Prices <tr><td>a<td>b</table>')).toMatch(/^Prices\n\n\| a/)
    expect(toText('<div>one<p>two<div>three</p>four</div>')).toBe('one\n\ntwo\n\nthree\n\nfour\n')
    expect(toText('<h2>q<h3>r</h2>s')).toBe('q\n\nr\n\ns\n')
  })
  it('counts lists as the page does', () => {
    expect(toText('<ol><li value=5>a<li>b</ol><ol reversed><li>c<li>d</ol>')).toBe(
      '5. a\n6. b\n\n2. c\n1. d\n',
    )
  })
  it('keeps powers', () => {
    expect(toText('<p>10<sup>6</sup> H<sub>2</sub>O x<sup>th</sup></p>')).toBe('10⁶ H₂O xth\n')
    expect(toMarkdown('<p>10<sup>6</sup></p>')).toBe('10<sup>6</sup>')
  })
  it('leaves plain addresses alone', () => {
    expect(toMarkdown('<p>Clone https://github.com/a/my_repo and <b>run</b> it</p>')).toBe(
      'Clone https://github.com/a/my_repo and **run** it',
    )
  })
  it('keeps the link around a heading, and the lists of Word', () => {
    expect(toMarkdown('<a href="/x"><h3>Hi</h3></a>')).toBe('### [Hi](/x)')
    const item = (level: number, mark: string, text: string) =>
      `<p class=MsoListParagraph style='mso-list:l0 level${level} lfo1'><![if !supportLists]><span style='mso-list:Ignore'>${mark}<span>&nbsp;&nbsp; </span></span><![endif]>${text}</p>\n`
    expect(toMarkdown(item(1, '·', 'First') + item(2, '1.', 'In') + item(1, '·', 'Second'))).toBe(
      '- First\n  1. In\n- Second',
    )
  })
})

describe('Markdown', () => {
  const html = (text: string) => markdownToHtml(text, { page: false, ids: false, html: true }).text
  it('keeps tabs in code, also in a list', () => {
    expect(html('```make\nall:\n\tcc\ta.c\n```')).toContain('all:\n\tcc\ta.c\n')
    expect(html('- x\n\n  ```\n  \ta\n  ```')).toContain('<code>\ta\n')
  })
  it('keeps pictures that are written into it', () => {
    const data = `data:image/png;base64,${'A'.repeat(5000)}=`
    expect(html(`![a](${data})`)).toBe(`<p><img src="${data}" alt="a" /></p>\n`)
    expect(html(`[a](${data})`)).not.toContain('data:')
  })
  const toc = (text: string, given = {}) =>
    tableOfContents(text, { from: 1, to: 6, numbered: false, place: false, ...given }).text
  it('leaves the word toc in code alone', () => {
    const text = '# T\n\n```\n<!-- toc -->\n```\n\n`<!-- toc -->`\n\n## A\n'
    expect(toc(text, { place: true })).toMatch(/^# T\n\n<!-- toc -->\n\n- \[T\]/)
    expect(toc(text, { place: true })).toContain('```\n<!-- toc -->\n```\n\n`<!-- toc -->`')
  })
  it('numbers past nine, and names code as code', () => {
    const text = `${'# A\n'.repeat(10)}## B\n`
    expect(toc(text, { numbered: true }).split('\n').slice(9, 11)).toEqual([
      '10. [A](#a-9)',
      '    1. [B](#b)',
    ])
    expect(toc('# `<Button>`\n# `__init__`')).toBe(
      '- [`<Button>`](#button)\n- [`__init__`](#__init__)\n',
    )
    expect(toc('# A  B\n# CO² ![x](y)\n> # Q\n\n# Q')).toBe(
      '- [A B](#a--b)\n- [CO²](#co)\n- [Q](#q-1)\n',
    )
  })
  it('replaces contents that stand close to the text', () => {
    const made = toc('# T\n<!-- toc -->\n- [Old](#old)\n<!-- tocstop -->\n\n## A', {
      place: true,
      from: 2,
    })
    expect(made).toBe('# T\n<!-- toc -->\n\n- [A](#a)\n\n<!-- tocstop -->\n\n## A')
    expect(toc('# T\n<!-- toc --><!-- tocstop -->\n## A', { place: true, from: 2 })).toContain(
      '- [A](#a)',
    )
  })
  const table = (text: string) => markdownTable(text, { align: 'keep', heading: true }).text
  it('loses no cells, and leaves code alone', () => {
    expect(table('|a|\n|-|\n|1|2|')).toBe('| a   |     |\n| --- | --- |\n| 1   | 2   |')
    const code = '> ```\n> |a|b|\n> |-|-|\n> ```\n\n    |a|b|\n    |-|-|\n\n|x|\n|---|'
    expect(table(code)).toBe(code.replace('|x|\n|---|', '| x   |\n| --- |'))
    expect(table('- |a|b|\n  |-|-|\n  |1|2|')).toBe(
      '- | a   | b   |\n  | --- | --- |\n  | 1   | 2   |',
    )
  })
  it('reads tables with an empty last cell, in quotes and in lists', () => {
    expect(table('| Item | Price | |\n|---|---|---|\n| a | 1 | x |')).toBe(
      '| Item | Price |     |\n| ---- | ----- | --- |\n| a    | 1     | x   |',
    )
    expect(table('> |a|b|\n> |-|-|\n> |1|2|')).toBe(
      '> | a   | b   |\n> | --- | --- |\n> | 1   | 2   |',
    )
    expect(table('- x\n\n    |a|b|\n    |-|-|\n    |1||')).toContain('    | 1   |     |')
  })
})
