import { describe, expect, it } from 'vitest'
import { findDates } from './dates'
import { detect, luhn, type Kind } from './detect'
import { extractText, type ExtractKind } from './extract'
import { redactText, REDACT_KINDS, type RedactOptions } from './redact'

const find = (kind: Kind, text: string) => detect(text, [kind]).map((f) => f.text)

describe('detect', () => {
  it.each<[Kind, string, string[]]>([
    [
      'email',
      'Write to asha.rao+x@mail.example.co.in, <b@c.io> or "x@y.org".',
      ['asha.rao+x@mail.example.co.in', 'b@c.io', 'x@y.org'],
    ],
    ['email', "----a@b.com 'q@r.com' a@b @c.com a@b..com", ['a@b.com', 'q@r.com']],
    ['email', 'आशा@उदाहरण.भारत', ['आशा@उदाहरण.भारत']],
    [
      'link',
      'See https://a.com/x_(y)?q=1, (http://b.org/z). www.c.net! ftp://d.e',
      ['https://a.com/x_(y)?q=1', 'http://b.org/z', 'www.c.net', 'ftp://d.e'],
    ],
    [
      'phone',
      'Call +91 98765 43210, 020 7946 0958 or (555) 010-9999.',
      ['+91 98765 43210', '020 7946 0958', '(555) 010-9999'],
    ],
    [
      'phone',
      'Ph.9876543210 Tel:-9876543210 919876543210 9876543210 2026',
      ['9876543210', '9876543210', '919876543210', '9876543210'],
    ],
    [
      'phone',
      'On 2026-12-23, 2019-2020, 10.0.0.1, 1,250,000 and ₹98765 43210 or 1 2 3 4 5 6 7',
      [],
    ],
    [
      'ip',
      '192.168.0.1, 999.1.1.1, 1.2.3.4.5 fe80::1 12:30:45 std::max 2001:db8:0:0:0:0:0:1',
      ['192.168.0.1', 'fe80::1', '2001:db8:0:0:0:0:0:1'],
    ],
    ['hashtag', '#coffee #दिल्ली a#b #1 #2go &#39; x.com/#top', ['#coffee', '#दिल्ली', '#2go']],
    ['mention', '@asha_1, me@x.com (@b.c) @', ['@asha_1', '@b.c']],
    [
      'number',
      '3 items at 1,250.50, -7 °C, 12,50,000, x9, 2026-12-23, ५०',
      ['3', '1,250.50', '-7', '12,50,000', '५०'],
    ],
    ['number', '1,2,3 1.2.3 0.5', ['1', '2', '3', '1.2', '0.5']],
    [
      'card',
      '4111 1111 1111 1111, 4111111111111111, 1234567890123456, 3782 822463 10005',
      ['4111 1111 1111 1111', '4111111111111111', '3782 822463 10005'],
    ],
    [
      'id',
      'Aadhaar 2345 6789 0123, PAN ABCDE1234F, SSN 123-45-6789, GB82 WEST 1234 5698 7654 32 and',
      ['2345 6789 0123', 'ABCDE1234F', '123-45-6789', 'GB82 WEST 1234 5698 7654 32'],
    ],
  ])('%s in %s', (kind, text, wanted) => expect(find(kind, text)).toEqual(wanted))

  it('checks card numbers', () => {
    expect(luhn('4111111111111111')).toBe(true)
    expect(luhn('4111111111111112')).toBe(false)
  })

  it('is quick with text made to be slow', () => {
    const kinds = REDACT_KINDS.map(({ value }) => value)
    for (const part of [
      'a',
      'a.',
      '1',
      '1 ',
      '1-',
      '@',
      'a@',
      '#',
      ':',
      '(',
      'A1',
      'http://',
      "'",
      '-',
      'jan ',
      '1,1.',
    ]) {
      const start = performance.now()
      detect(part.repeat(200_000 / part.length), kinds)
      expect(performance.now() - start, part).toBeLessThan(4000)
    }
  })
})

describe('findDates', () => {
  const dates = (text: string, dayFirst = true) =>
    findDates(text, dayFirst).map((d) => [
      text.slice(d.start, d.end),
      new Date(d.time).toISOString().slice(0, 16),
    ])
  it.each<[string, string, string]>([
    ['on 2026-12-23.', '2026-12-23', '2026-12-23T00:00'],
    ['at 2026-12-23T14:30:00Z!', '2026-12-23T14:30:00Z', '2026-12-23T14:30'],
    ['04/03/25 x', '04/03/25', '2025-03-04T00:00'],
    ['12/23/2026', '12/23/2026', '2026-12-23T00:00'],
    ['23rd of December, 2026', '23rd of December, 2026', '2026-12-23T00:00'],
    ['Dec 23, 2026 at', 'Dec 23, 2026', '2026-12-23T00:00'],
    ['23-Dec-99', '23-Dec-99', '1999-12-23T00:00'],
    ['२३ नहीं 23 दिसंबर 2026 को', '23 दिसंबर 2026', '2026-12-23T00:00'],
    ['May 2026', 'May 2026', '2026-05-01T00:00'],
  ])('%s', (text, found, time) => expect(dates(text)).toEqual([[found, time]]))
  it('leaves what is no date', () => {
    expect(dates('2026-02-30 1/2 v1.2.3 31/31/2026 maybe 5 192.168.10.12 marching 4')).toEqual([])
  })
})

const extract = (text: string, kinds: ExtractKind[], given = {}) =>
  extractText(text, { kinds, once: true, sort: false, table: false, ...given })

describe('extractText', () => {
  const text = 'a@b.com A@B.com 10 9 @me =x@y.com'
  it('lists each once, or all of them', () => {
    expect(extract(text, ['email']).text).toBe('a@b.com\nx@y.com\n')
    expect(extract(text, ['email'], { once: false }).text).toBe('a@b.com\nA@B.com\nx@y.com\n')
    expect(extract(text, ['number'], { sort: true }).text).toBe('9\n10\n')
  })
  it('puts headings over more than one kind', () => {
    expect(extract(text, ['email', 'mention', 'ip']).text).toBe(
      'Emails\na@b.com\nx@y.com\n\n@ mentions\n@me\n',
    )
  })
  it('makes a table a spreadsheet can open safely', () => {
    expect(extract('@me a@b.com a@b.com', ['email', 'mention'], { table: true }).text).toBe(
      "Kind,Found,Times\nEmail,a@b.com,2\nMention,'@me,1\n",
    )
  })
  it('gives nothing for nothing', () => {
    expect(extract('', ['email'])).toMatchObject({ text: '', found: 0 })
    expect(extract('a@b.com', [])).toMatchObject({ text: '', found: 0 })
  })
})

const base: RedactOptions = { words: '', kinds: [], style: 'label', own: 'XXX', keep: [] }
const redact = (text: string, given: Partial<RedactOptions>, stem = '') =>
  redactText(text, { ...base, ...given }, { stem })

describe('redactText', () => {
  it('gives the same thing the same stand-in', () => {
    const made = redact(
      'Asha Rao (asha@x.com) met Ben. ASHA  RAO wrote to Asha@X.com, +91 98765 43210 / +91-9876543210.',
      {
        words: 'Ben\nAsha Rao',
        kinds: ['email', 'phone'],
      },
    )
    expect(made.text).toBe(
      '[NAME 2] ([EMAIL 1]) met [NAME 1]. [NAME 2] wrote to [EMAIL 1], [PHONE 1] / [PHONE 1].',
    )
  })
  it('finds a name over a line end, with a hidden sign or an accent in two parts', () => {
    const made = redact('José Díaz, Jose\u0301 Di\u0301az, José\nDíaz, Jo\u200bsé Díaz, O’Neil', {
      words: "José Díaz\nO'Neil",
    })
    expect(made.text).toBe('[NAME 1], [NAME 1], [NAME 1]\n[NAME 1], [NAME 1], [NAME 2]')
  })
  it('does not let another kind hide a name', () => {
    // "12 May" is a date, #Asha a hashtag and the link holds it too
    const made = redact('On 12 May Smith came. #Asha https://x.com/asha', {
      words: 'May Smith\nAsha',
      kinds: ['phone'],
    })
    expect(made.text).toBe('On 12 [NAME 1] came. #[NAME 2] https://x.com/[NAME 2]')
  })
  it('warns of what is left', () => {
    const made = redact('Asha Rao, Asha, Raosaheb', { words: 'Asha Rao\nRao' })
    expect(made.text).toBe('[NAME 1], Asha, Raosaheb')
    expect(made.notes.join(' ')).toMatch(/Raosaheb.*Asha \(1 time\)/)
  })
  it('leaves in what is unticked, and says how it would have been', () => {
    const first = redact('a@b.com c@d.com', { kinds: ['email'] })
    const made = redact('a@b.com c@d.com', { kinds: ['email'], keep: [first.finds[0].key] })
    expect(made.text).toBe('a@b.com [EMAIL 2]')
    expect(made.finds[0]).toMatchObject({ kept: true, times: 1 })
  })
  it('hides the length with a bar, and takes your own words as they are', () => {
    expect(redact('Al and Alexandria', { words: 'Al\nAlexandria', style: 'bar' }).text).toBe(
      '█████ and █████',
    )
    expect(redact('Al', { words: 'Al', style: 'own', own: '$&' }).text).toBe('$&')
  })
  it('takes names out of the file’s own name', () => {
    expect(redact('', { words: 'Asha Rao' }, 'contract-asha_rao-final').stem).toBe(
      'contract-NAME 1-final',
    )
    expect(redact('', { words: 'Asha Rao', style: 'bar' }, 'AshaRao').stem).toBe('redacted')
  })
  it('takes all numbers when asked, dates too', () => {
    expect(redact('5 on 2026-12-23 at 9876543210', { kinds: ['number'] }).text).not.toMatch(
      /\d(?!\])/,
    )
  })
  it('leaves none of a thousand random secrets behind', () => {
    const names = ['Priya Nair', 'Zoë', "D'Souza", 'राम कुमार', '李雷', 'Al']
    const parts = ['hello', 'the', '(', ')', ',', '\n', '-', '"', 'x1', '🙂']
    let seed = 7
    const next = (n: number) => (seed = (seed * 48271) % 2147483647) % n
    for (let i = 0; i < 1000; i++) {
      const words = Array.from({ length: 12 }, () =>
        next(3) ? parts[next(parts.length)] : names[next(names.length)],
      )
      const made = redact(words.join(' '), { words: names.join('\n') })
      for (const name of names) expect(made.text.includes(name), words.join(' ')).toBe(false)
    }
  })
})
