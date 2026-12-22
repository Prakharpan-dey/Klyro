import { describe, expect, it } from 'vitest'
import { parseInline, parseMarkdown, safeHref, spansText, type Block } from './markdown'

const inline = (text: string) => parseInline(text)
const only = <K extends Block['kind']>(source: string, kind: K) => {
  const blocks = parseMarkdown(source)
  expect(blocks.map((b) => b.kind)).toEqual([kind])
  return blocks[0] as Extract<Block, { kind: K }>
}

describe('inline text', () => {
  it('reads bold, italic, both, strikethrough and code', () => {
    expect(inline('a **b** *c* ***d*** ~~e~~ `f`')).toEqual([
      { text: 'a ' },
      { text: 'b', bold: true },
      { text: ' ' },
      { text: 'c', italic: true },
      { text: ' ' },
      { text: 'd', bold: true, italic: true },
      { text: ' ' },
      { text: 'e', strike: true },
      { text: ' ' },
      { text: 'f', code: true },
    ])
  })

  it('nests one style in another', () => {
    expect(inline('**a *b* c**')).toEqual([
      { text: 'a ', bold: true },
      { text: 'b', bold: true, italic: true },
      { text: ' c', bold: true },
    ])
    expect(inline('**a*b*')).toEqual([{ text: '**a' }, { text: 'b', italic: true }])
  })

  it('leaves marks alone that are not emphasis', () => {
    for (const text of ['snake_case_name', '2 * 3 * 4', 'a ** b', '~5 minutes~', '**open']) {
      expect(inline(text)).toEqual([{ text }])
    }
    expect(inline('\\*not\\* &amp; &#169; &nope;')).toEqual([{ text: '*not* & © &nope;' }])
  })

  it('reads links, and keeps only safe addresses', () => {
    expect(inline('[a **b**](https://x.org/p_(1) "t")')).toEqual([
      { text: 'a ', href: 'https://x.org/p_(1)' },
      { text: 'b', bold: true, href: 'https://x.org/p_(1)' },
    ])
    expect(inline('see https://x.org/a.')).toEqual([
      { text: 'see ' },
      { text: 'https://x.org/a', href: 'https://x.org/a' },
      { text: '.' },
    ])
    expect(inline('<me@x.org>')).toEqual([{ text: 'me@x.org', href: 'mailto:me@x.org' }])
    for (const bad of ['javascript:alert(1)', 'data:text/html,x', 'file:///c:/x', '../a.md']) {
      expect(inline(`[a](${bad})`)).toEqual([{ text: 'a' }])
      expect(safeHref(bad)).toBeUndefined()
    }
  })

  it('keeps the description of a picture, also inside a link', () => {
    expect(inline('![A cat](https://x.org/c.png)')).toEqual([{ text: 'A cat', picture: true }])
    expect(inline('[![build](b.svg)](https://x.org)')).toEqual([
      { text: 'build', picture: true, href: 'https://x.org/' },
    ])
  })

  it('shows HTML as the text it is', () => {
    const html = '<b onclick="x()">hi</b><script>alert(1)</script>'
    expect(inline(html)).toEqual([{ text: html }])
  })

  it('joins wrapped lines and honours asked-for breaks', () => {
    expect(inline('a\nb  \nc\\\nd')).toEqual([
      { text: 'a b' },
      { text: '', breaks: true },
      { text: 'c' },
      { text: '', breaks: true },
      { text: 'd' },
    ])
  })
})

describe('blocks', () => {
  it('reads both kinds of heading', () => {
    const blocks = parseMarkdown('# One #\nText\n\nTwo\n---\n###### Six\n#hash')
    expect(blocks).toMatchObject([
      { kind: 'heading', level: 1, spans: [{ text: 'One' }] },
      { kind: 'paragraph' },
      { kind: 'heading', level: 2, spans: [{ text: 'Two' }] },
      { kind: 'heading', level: 6 },
      { kind: 'paragraph', spans: [{ text: '#hash' }] },
    ])
  })

  it('keeps code exactly as written', () => {
    expect(only('```js\nif (a) {\n  *b*\n\n}\n```', 'code').text).toBe('if (a) {\n  *b*\n\n}')
    expect(only('    x = 1\n\n    y = 2', 'code').text).toBe('x = 1\n\ny = 2')
    expect(only('~~~\nnever closed', 'code').text).toBe('never closed')
  })

  it('nests lists, by the width of the marker or by two spaces', () => {
    const list = only('1. a\n   - b\n     - c\n2. d\n  - e', 'list')
    expect(list).toMatchObject({
      ordered: true,
      start: 1,
      tight: true,
      items: [
        {
          children: [
            { kind: 'paragraph' },
            {
              kind: 'list',
              ordered: false,
              items: [{ children: [{ kind: 'paragraph' }, { kind: 'list' }] }],
            },
          ],
        },
        { children: [{ spans: [{ text: 'd' }] }, { kind: 'list' }] },
      ],
    })
  })

  it('reads tasks, start numbers, loose lists and code in an item', () => {
    expect(only('- [x] done\n- [ ] not yet\n- plain', 'list').items.map((i) => i.checked)).toEqual([
      true,
      false,
      undefined,
    ])
    expect(only('7) a\n8) b', 'list').start).toBe(7)
    expect(only('- a\n\n- b', 'list').tight).toBe(false)
    expect(only('- a\n  ```\n  x\n\n  y\n  ```\n- b', 'list')).toMatchObject({
      tight: true,
      items: [{ children: [{ kind: 'paragraph' }, { kind: 'code', text: 'x\n\ny' }] }, {}],
    })
  })

  it('does not turn a wrapped year into a list', () => {
    expect(only('It was in\n1986. A great year', 'paragraph').spans).toEqual([
      { text: 'It was in 1986. A great year' },
    ])
  })

  it('reads quotes with blocks inside and lines left unmarked', () => {
    expect(only('> # A\n> b\nc\n> - d', 'quote').children).toMatchObject([
      { kind: 'heading' },
      { kind: 'paragraph', spans: [{ text: 'b c' }] },
      { kind: 'list' },
    ])
  })

  it('reads tables with alignment, escaped pipes and short rows', () => {
    const table = only(
      '| a | b | c |\n|:--|:-:|--:|\n| 1 \\| 2 | **x** |\n| 3 | 4 | 5 | 6 |',
      'table',
    )
    expect(table.align).toEqual(['left', 'center', 'right'])
    expect(table.head.map(spansText)).toEqual(['a', 'b', 'c'])
    expect(table.rows.map((row) => row.map(spansText))).toEqual([
      ['1 | 2', 'x'],
      ['3', '4', '5'],
    ])
  })

  it('tells rules, lists and headings apart', () => {
    expect(parseMarkdown('***\n\n- - -\n\n___').map((b) => b.kind)).toEqual([
      'rule',
      'rule',
      'rule',
    ])
  })

  it('follows link definitions wherever they are', () => {
    const [first] = parseMarkdown('[Docs][d] and [d]\n\n[d]: https://x.org "Title"')
    expect(first).toMatchObject({
      spans: [
        { text: 'Docs', href: 'https://x.org/' },
        { text: ' and ' },
        { text: 'd', href: 'https://x.org/' },
      ],
    })
  })
})

describe('hostile input', () => {
  const N = 60_000
  const cases: Record<string, string> = {
    asterisks: '*'.repeat(N),
    'asterisk pairs': '*a '.repeat(N / 3),
    'closing asterisks': 'a* '.repeat(N / 3),
    'mixed marks': '*a_ **b__ '.repeat(N / 10),
    'both ways': 'a**b'.repeat(N / 4) + 'c*'.repeat(N / 4),
    tildes: '~~a '.repeat(N / 4),
    brackets: '['.repeat(N),
    'nested links': '['.repeat(N / 2) + 'a' + '](b)'.repeat(N / 8),
    'nested pictures': '!['.repeat(N / 6) + 'a' + '](b)'.repeat(N / 6),
    'open links': '[a](b'.repeat(N / 5),
    'open angles': '[a](<b'.repeat(N / 6),
    'open addresses': '[]('.repeat(N / 3),
    'links in emphasis': '*a [x](y) '.repeat(N / 10),
    backticks: '`'.repeat(N),
    'growing backticks': Array.from({ length: 340 }, (_, i) => '`'.repeat(i + 1)).join(' '),
    'lone backticks': '`a``b'.repeat(N / 5),
    'angle brackets': '<a'.repeat(N / 2),
    ampersands: '&a'.repeat(N / 2),
    addresses: 'https://'.repeat(N / 8),
    quotes: '>'.repeat(N),
    'quote lines': '>'.repeat(300).concat(' a\n').repeat(200),
    'nested bullets': '- '.repeat(N / 2) + 'a',
    'stepped bullets': Array.from({ length: 300 }, (_, i) => `${'  '.repeat(i)}- a`).join('\n'),
    'rule that is not': '* '.repeat(N / 2) + 'x',
    pipes: `${'|a'.repeat(5000)}|\n${'|-'.repeat(5000)}|\n${'|b\n'.repeat(5000)}`,
    hashes: '#'.repeat(N) + ' ' + '#'.repeat(N),
    'blank lines': '- a\n' + '\n'.repeat(N) + 'b',
    definition: '[a]: ' + '('.repeat(N) + ' b',
    spaces: 'a' + ' '.repeat(N) + 'b',
  }

  it.each(Object.entries(cases))('is quick with %s', (_, source) => {
    const started = performance.now()
    parseMarkdown(source)
    // the usual answer is well under a tenth of this; the rest is for slow machines
    expect(performance.now() - started).toBeLessThan(1500)
  })

  it('stops nesting at a fixed depth without losing the text', () => {
    let blocks = parseMarkdown('> '.repeat(5000) + 'deep')
    let depth = 0
    while (blocks[0].kind === 'quote') {
      blocks = blocks[0].children
      depth++
    }
    expect(depth).toBe(10)
    expect(blocks[0].kind === 'paragraph' && spansText(blocks[0].spans)).toContain('deep')
  })
})
