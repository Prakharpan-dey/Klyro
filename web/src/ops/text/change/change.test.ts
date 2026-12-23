import { describe, expect, it } from 'vitest'
import { changeCase, type CaseStyle } from './case'
import { cleanText, plainLatin, type CleanTextOptions } from './clean'
import { pairProblem, replaceText, type ReplaceOptions } from './replace'
import { slugLines, slugOf } from './slug'
import { widthOf, wrapText } from './wrap'

const to = (style: CaseStyle, text: string, keepNames = true) =>
  changeCase(text, { style, keepNames })

describe('changeCase', () => {
  it.each<[CaseStyle, string, string]>([
    ['upper', 'straße é ñ हिंदी', 'STRASSE É Ñ हिंदी'],
    ['lower', 'ΟΔΟΣ ÉCOLE', 'οδος école'],
    ['swap', 'Hello wORLD', 'hELLO World'],
    ['title', 'the lord of the rings: a new beginning', 'The Lord of the Rings: A New Beginning'],
    ['title', 'what NASA told iPhone users to look for', 'What NASA Told iPhone Users to Look For'],
    ['title', 'THE END OF THE ROAD', 'The End of the Road'],
    [
      'title',
      "don't stop o'brien’s well-known state-of-the-art",
      "Don't Stop O'Brien’s Well-Known State-of-the-Art",
    ],
    ['title', 'élan vital', 'Élan Vital'],
    ['sentence', 'so do i. the U.S. army, i.e. them', 'So do I. The U.S. army, i.e. them'],
    ['sentence', 'NASA, ESA and JAXA', 'NASA, ESA and JAXA'],
    ['snake', '3D model item2Name', '3d_model_item2_name'],
    ['sentence', 'tHE QUICK BROWN fox', 'The quick brown fox'],
    ['sentence', 'HELLO THERE. HOW ARE YOU? FINE', 'Hello there. How are you? Fine'],
    [
      'sentence',
      'This Is What NASA Said. i think i’m right',
      'This is what NASA said. I think I’m right',
    ],
    ['sentence', '“hello,” she said. “bye.”', '“Hello,” she said. “Bye.”'],
    [
      'sentence',
      'at 5 p.m. on monday, etc. and so on... yes. no',
      'At 5 p.m. on monday, etc. and so on... yes. No',
    ],
    ['camel', 'Hello big World', 'helloBigWorld'],
    ['pascal', 'user_first-name', 'UserFirstName'],
    ['snake', 'XMLHttpRequest2 isReady', 'xml_http_request2_is_ready'],
    ['kebab', "  Don't Panic!  ", 'dont-panic'],
    ['constant', 'maxRetryCount', 'MAX_RETRY_COUNT'],
    ['dot', 'App Config / Name', 'app.config.name'],
    ['snake', 'नमस्ते दुनिया', 'नमस्ते_दुनिया'],
  ])('%s: %s', (style, text, wanted) => expect(to(style, text)).toBe(wanted))

  it('sees sentences over the end of a line', () => {
    const text =
      'the committee had not yet been able to agree\non what it should say. then it did.\nWHAT NOW'
    expect(to('sentence', text)).toBe(
      'The committee had not yet been able to agree\non what it should say. Then it did.\nWhat now',
    )
  })
  it('works line by line and keeps every line end', () => {
    expect(to('kebab', 'One Two\r\n\r\nThree Four\n')).toBe('one-two\r\n\r\nthree-four\n')
    expect(to('title', 'one two\r\nthree\r')).toBe('One Two\r\nThree\r')
  })
  it('can change names too', () => {
    expect(to('sentence', 'Ask NASA now', false)).toBe('Ask nasa now')
  })
})

const replace = (text: string, given: Partial<ReplaceOptions> & Pick<ReplaceOptions, 'pairs'>) =>
  replaceText(text, { patterns: false, matchCase: false, wholeWords: false, ...given })

describe('replaceText', () => {
  it('does all pairs at once, so two can be swapped', () => {
    const pairs = [
      { find: 'cat', replace: 'dog' },
      { find: 'dog', replace: 'cat' },
    ]
    expect(replace('cat and dog', { pairs }).text).toBe('dog and cat')
  })
  it('takes signs as they are, in both boxes', () => {
    expect(
      replace('a.b (c) $1', {
        pairs: [
          { find: '(c)', replace: '$&' },
          { find: '.', replace: '\\n' },
        ],
      }).text,
    ).toBe('a\\nb $& $1')
  })
  it('minds capitals and whole words when asked', () => {
    const pairs = [{ find: 'he', replace: 'she' }]
    expect(replace('He, the he', { pairs }).text).toBe('she, tshe she')
    expect(replace('He, the he', { pairs, matchCase: true, wholeWords: true }).text).toBe(
      'He, the she',
    )
    expect(
      replace('काम कामना', { pairs: [{ find: 'काम', replace: 'X' }], wholeWords: true }).text,
    ).toBe('X कामना')
  })
  it('never takes half a letter', () => {
    expect(replace('cafe\u0301 cafe', { pairs: [{ find: 'cafe', replace: 'tea' }] }).text).toBe(
      'cafe\u0301 tea',
    )
  })
  it('takes either apostrophe, and words in Chinese', () => {
    expect(replace('don’t', { pairs: [{ find: "don't", replace: 'do' }] }).text).toBe('do')
    expect(
      replace('我喜欢茶', { pairs: [{ find: '喜欢', replace: '爱' }], wholeWords: true }).text,
    ).toBe('我爱茶')
    expect(
      replace('foo', {
        pairs: [
          { find: 'Foo', replace: 'x' },
          { find: 'foo', replace: 'y' },
        ],
      }).each,
    ).toEqual([1, 1])
  })
  it('finds an accent written either way', () => {
    expect(replace('caf\u00e9 cafe\u0301', { pairs: [{ find: 'café', replace: 'x' }] }).text).toBe(
      'x x',
    )
  })
  it('takes the longer of two finds', () => {
    const pairs = [
      { find: 'cat', replace: '1' },
      { find: 'category', replace: '2' },
    ]
    expect(replace('category cat', { pairs }).text).toBe('2 1')
  })
  it('fills in patterns as the browser does', () => {
    const texts = ['2026-12-23 and 1999-01-02', 'aXbX']
    const cases: [string, string][] = [
      ['(\\d+)-(\\d+)-(\\d+)', '$3/$2/$1 $$ $& $4 $10'],
      ['(?<y>\\d{4})', '<$<y>>$<no>'],
      ['X', "[$`|$']"],
      ['(z)?X', '<$1>'],
    ]
    for (const text of texts) {
      for (const [find, become] of cases) {
        const made = replace(text, {
          pairs: [{ find, replace: become }],
          patterns: true,
          matchCase: true,
        })
        expect(made.text).toBe(text.replace(new RegExp(find, 'gmu'), become))
      }
    }
  })
  it('keeps Windows line ends, and leaves mixed ones alone', () => {
    const pairs = [{ find: 'a$', replace: 'b\\nc' }]
    expect(replace('a\r\na\r\n', { pairs, patterns: true }).text).toBe('b\r\nc\r\nb\r\nc\r\n')
    expect(replace('x\r\ny\nz', { pairs: [{ find: 'z', replace: 'Z' }] }).text).toBe('x\r\ny\nZ')
  })
  it('shows what changes, with its line', () => {
    const made = replace('one\ntwo cat\nthree', {
      pairs: [
        { find: 'cat', replace: 'dog' },
        { find: 'no', replace: '' },
      ],
    })
    expect(made.table!.rows).toEqual([['2', 'two cat', 'two dog']])
    expect(made.each).toEqual([1, 0])
  })
  it('says what is wrong with a pattern', () => {
    expect(
      pairProblem({
        pairs: [{ find: '(', replace: '' }],
        patterns: true,
        matchCase: true,
        wholeWords: false,
      }),
    ).toMatch(/unterminated group/)
    // refused by the strict rules, and fine by the older ones
    expect(replace('a-b', { pairs: [{ find: '\\-', replace: '+' }], patterns: true }).text).toBe(
      'a+b',
    )
  })
  it('stops at patterns that match nothing at all', () => {
    expect(replace('ab', { pairs: [{ find: 'x*', replace: '-' }], patterns: true }).text).toBe(
      '-a-b-',
    )
  })
})

const off: CleanTextOptions = {
  ends: false,
  starts: false,
  inner: false,
  blank: 'keep',
  hidden: false,
  unwrap: false,
  quoted: false,
  plain: false,
  accents: false,
}

describe('cleanText', () => {
  it('changes nothing with everything off', () => {
    const text = '  a  b \r\n\n\n“c” \u200b\r'
    expect(cleanText(text.replaceAll('\r', ''), off).text).toBe(text.replaceAll('\r', ''))
  })
  it('does each thing on its own', () => {
    expect(cleanText('a  \n b\t', { ...off, ends: true }).text).toBe('a\n b')
    expect(cleanText('  a\n\tb', { ...off, starts: true }).text).toBe('a\nb')
    expect(cleanText('  a   b\t\tc', { ...off, inner: true }).text).toBe('  a b\t\tc')
    expect(cleanText('\n\na\n\n \n\nb\n\n', { ...off, blank: 'one' }).text).toBe('a\n\nb\n')
    expect(cleanText('a\n\nb\n', { ...off, blank: 'none' }).text).toBe('a\nb\n')
    expect(cleanText('a\u200bb\u00a0c', { ...off, hidden: true }).text).toBe('ab c')
    expect(cleanText('> > hi\n>there', { ...off, quoted: true }).text).toBe('hi\nthere')
    expect(cleanText('“It’s” – so… —', { ...off, plain: true }).text).toBe('"It\'s" - so... -')
    expect(cleanText('Crème brûlée, Łódź, straße', { ...off, accents: true }).text).toBe(
      'Creme brulee, Lodz, strasse',
    )
  })
  it('leaves the vowels of Hindi and joined emoji alone', () => {
    const text = 'हिंदी में क्‍या 👩‍👩‍👧 й'
    expect(cleanText(text, { ...off, accents: true, hidden: true }).text).toBe(text)
    expect(plainLatin('ज़')).toBe('ज़'.normalize('NFC'))
  })
  it('knows which dashes to keep', () => {
    const on = { ...off, unwrap: true, hidden: true }
    const join = (a: string, b: string) =>
      cleanText(`${'x'.repeat(40)} ${a}\n${b}`, on).text.slice(41)
    expect(join('exam\u00ad', 'ple')).toBe('example')
    expect(join('https://example.com/a-', 'long.html')).toBe('https://example.com/a-long.html')
    expect(join('state-of-the-', 'art')).toBe('state-of-the-art')
    expect(join('Vor-', 'und Nachteile')).toBe('Vor- und Nachteile')
    expect(cleanText('Roses are red\nViolets are blue\nSugar is sweet', on).text).toContain('\n')
  })
  it('joins quoted lines, and long texts quickly', () => {
    const on = { ...off, unwrap: true }
    const text = '> we got the very long file that you sent to us\n> on Monday and it is very fine'
    expect(cleanText(text, on).text).toBe(
      '> we got the very long file that you sent to us on Monday and it is very fine',
    )
    const start = performance.now()
    cleanText('forty letters are in this one line, yes.\n'.repeat(50_000), on)
    expect(performance.now() - start).toBeLessThan(5000)
  })
  it('puts broken lines back together', () => {
    const text = [
      'This is a paragraph that a PDF broke into lines be-',
      'cause every one of them was as wide as the page it',
      'stood on.',
      'The next one starts here, and is also long enough to',
      'be broken.',
      '',
      '- one item in a list that is long enough to be full',
      '- two',
    ].join('\n')
    const made = cleanText(text, { ...off, unwrap: true })
    expect(made.text.split('\n')).toEqual([
      'This is a paragraph that a PDF broke into lines because every one of them was as wide as the page it stood on.',
      'The next one starts here, and is also long enough to be broken.',
      '',
      '- one item in a list that is long enough to be full',
      '- two',
    ])
    expect(made.notes.join(' ')).toContain('because')
  })
})

describe('slugs', () => {
  const options = { separator: '-', other: 'keep', dropSmall: false } as const
  it.each([
    ['Hello, World!', 'hello-world'],
    ["Don't Panic & Carry On", 'dont-panic-and-carry-on'],
    ['Crème Brûlée: 100% Easy', 'creme-brulee-100-percent-easy'],
    ['  --  ', ''],
    ['❤️ Love', 'love'],
    ['1️⃣ First', '1-first'],
    ['👨‍👩‍👧', ''],
    ['क्‍या है', 'क्‍या-है'],
    ['हिंदी में लेख', 'हिंदी-में-लेख'],
    ['ﬁve ½', 'five-1-2'],
  ])('%s', (title, slug) => expect(slugOf(title, options)).toBe(slug))
  it('writes other alphabets with Latin letters where it can', () => {
    const latin = { ...options, other: 'latin' } as const
    expect(slugOf('Привет, мир', latin)).toBe('privet-mir')
    expect(slugOf('Καλημέρα κόσμε', latin)).toBe('kalimera-kosme')
    expect(slugOf('हिंदी abc ŋ २०', latin)).toBe('abc-20')
  })
  it('cuts at a word, and drops small words but not all of them', () => {
    expect(slugOf('one two three', { ...options, most: 9 })).toBe('one-two')
    expect(slugOf('extraordinary', { ...options, most: 5 })).toBe('extra')
    expect(slugOf('The end of the road', { ...options, dropSmall: true })).toBe('end-road')
    expect(slugOf('To be or', { ...options, dropSmall: true })).toBe('to-be-or')
  })
  it('cuts a numbered one cleanly', () => {
    expect(slugLines('abcdefg hi\nabcdefg hi', { ...options, most: 10 }).text).toBe(
      'abcdefg-hi\nabcdefg-2',
    )
  })
  it('numbers repeats, never twice the same', () => {
    const made = slugLines('A\na\nA 2\n\n?\nA', options)
    expect(made).toEqual({ text: 'a\na-2\na-2-2\n\na-3', made: 4, empty: 1, repeated: 3 })
  })
})

describe('wrapText', () => {
  const at = (
    width: number,
    mode: 'lines' | 'paragraphs' | 'join' = 'lines',
    breakWords = false,
  ) => ({ width, mode, breakWords })
  it('breaks at spaces and never past the width', () => {
    const text = 'The quick brown fox jumps over the lazy dog. '.repeat(20).trim()
    const made = wrapText(text, at(30))
    expect(Math.max(...made.split('\n').map((l) => l.length))).toBeLessThanOrEqual(30)
    expect(made.replaceAll('\n', ' ')).toBe(text)
  })
  it('keeps indents, quotes and the hang of a list', () => {
    expect(wrapText('  aa bb cc', at(7))).toBe('  aa bb\n  cc')
    expect(wrapText('> aa bb cc', at(7))).toBe('> aa bb\n> cc')
    expect(wrapText('- aa bb cc', at(7))).toBe('- aa bb\n  cc')
  })
  it('counts wide signs as two, and breaks Chinese without spaces', () => {
    expect(widthOf('日本a')).toBe(5)
    expect(widthOf('हिंदी')).toBe(2)
    const made = wrapText('我喜欢读书，也喜欢写字。'.repeat(4), at(20))
    expect(Math.max(...made.split('\n').map(widthOf))).toBeLessThanOrEqual(20)
    expect(made.replaceAll('\n', '')).toBe('我喜欢读书，也喜欢写字。'.repeat(4))
    expect(made).not.toMatch(/^[，。]/m)
  })
  it('cuts long words only when asked', () => {
    expect(wrapText('abcdefghij k', at(4))).toBe('abcdefghij\nk')
    expect(wrapText('abcdefghij k', at(4, 'lines', true))).toBe('abcd\nefgh\nij k')
    expect(
      wrapText('aa abcdefg', at(4, 'lines', true))
        .split('\n')
        .every((l) => l.length <= 4),
    ).toBe(true)
  })
  it('keeps the marks of comments in code', () => {
    expect(wrapText('  # aa bb cc', at(9), 'x.py')).toBe('  # aa bb\n  # cc')
    expect(wrapText(' * aa bb cc', at(8), 'x.js')).toBe(' * aa bb\n * cc')
    expect(wrapText('# aa bb cc', at(7), 'x.md')).toBe('# aa bb\ncc')
  })
  it('makes paragraphs anew, and joins them', () => {
    const text = 'one two\nthree four\n\nfive\n- six\n- seven\nmore\n'
    expect(wrapText(text, at(80, 'join'))).toBe('one two three four\n\nfive\n- six\n- seven more\n')
    expect(wrapText(text, at(9, 'paragraphs'))).toBe(
      'one two\nthree\nfour\n\nfive\n- six\n- seven\n  more\n',
    )
  })
})
