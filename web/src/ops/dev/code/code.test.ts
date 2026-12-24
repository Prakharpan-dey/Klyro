import { describe, expect, it } from 'vitest'
import { CODE_LANGUAGES, colourCode, guessLanguage, type CodeLanguage } from './colour'
import { codeSvg, readLines, THEMES } from './picture'
import { contrast } from '../../design/colour/contrast'
import { readColour } from '../../design/colour/space'

const kinds = (code: string, language: CodeLanguage) =>
  Object.fromEntries(
    colourCode(code, language)
      .flat()
      .map(({ text, kind }) => [text.trim(), kind]),
  )

const SAMPLES: [CodeLanguage, string][] = [
  [
    'javascript',
    "const re = /a[/]b/g // x\nlet a = `x ${1}\n y` /* z\n z */ + 'q'; foo(a / b / c)\nclass A extends B {}",
  ],
  [
    'python',
    'def f(x: int) -> str:\n    """doc\n    more"""\n    return f"{x}" # no\n@cached\nclass A: pass',
  ],
  [
    'html',
    '<!-- c --><!doctype html>\n<a href="x" data-y=1 hidden>a &lt; b</a><script>let a = 1</script><br/>a < b',
  ],
  ['css', '@media print { a:hover, .b > #abc { color: #fff; margin: -1.5rem 0 } } /* x'],
  ['json', '{"a": [1, true, "b\\"c"], "d": null}'],
  ['sql', "SELECT count(*) FROM t WHERE a = 'it''s' -- x"],
  ['bash', '#!/bin/bash\nfor f in *.txt; do echo "$f" # x\ndone'],
  ['rust', "fn a<'a>(x: &'a str) -> char { println!(\"{}\", 'c'); 'c' }"],
  ['yaml', 'name: x # c\nlist:\n  - "a: b"\n  - http://x#y'],
  ['c', '#include <stdio.h>\nint main(void) { return 0x1F; }'],
  ['php', '<?php\n$a = "x"; # no\n#[Attr]\nfunction f() {}'],
]

describe('colourCode', () => {
  it.each(SAMPLES)('loses nothing of %s', (_, code) => {
    for (const { value } of CODE_LANGUAGES) {
      const back = colourCode(code, value)
        .map((line) => line.map(({ text }) => text).join(''))
        .join('\n')
      expect(back).toBe(code)
    }
  })
  it('knows what is what', () => {
    expect(kinds(SAMPLES[0][1], 'javascript')).toMatchObject({
      '/a[/]b/g': 'string',
      '// x': 'comment',
      const: 'keyword',
      foo: 'name',
      B: 'type',
    })
    expect(kinds('foo(a / b / c)', 'javascript')).not.toHaveProperty('/ b /')
    expect(kinds('a.class', 'javascript').class).not.toBe('keyword')
    expect(kinds(SAMPLES[1][1], 'python')).toMatchObject({
      '"""doc': 'string',
      def: 'keyword',
      '# no': 'comment',
      '@cached': 'type',
    })
    expect(kinds(SAMPLES[2][1], 'html')).toMatchObject({
      '<!-- c -->': 'comment',
      href: 'name',
      '"x"': 'string',
      let: 'keyword',
    })
    expect(kinds(SAMPLES[3][1], 'css')).toMatchObject({
      '#fff': 'number',
      color: 'name',
      '#abc': 'type',
      '@media': 'keyword',
    })
    expect(kinds(SAMPLES[4][1], 'json')).toMatchObject({
      '"a"': 'name',
      '"b\\"c"': 'string',
      true: 'keyword',
    })
    expect(kinds(SAMPLES[5][1], 'sql')).toMatchObject({
      SELECT: 'keyword',
      "'it''s'": 'string',
      '-- x': 'comment',
    })
    expect(kinds(SAMPLES[7][1], 'rust')).toMatchObject({ "'c'": 'string', println: 'name' })
    expect(kinds(SAMPLES[8][1], 'yaml')).toMatchObject({ name: 'name', '# c': 'comment' })
  })
  it('is quick with code that never ends a text', () => {
    const from = performance.now()
    colourCode('`${"'.repeat(20_000), 'javascript')
    colourCode('<a '.repeat(20_000), 'html')
    colourCode('a { b '.repeat(3_000), 'css')
    expect(performance.now() - from).toBeLessThan(3000)
  })
})

it('guesses the language', () => {
  for (const [language, code] of SAMPLES) expect(guessLanguage(code), code).toBe(language)
  expect(guessLanguage('Just a sentence.')).toBe('plain')
  expect(guessLanguage('Let us import function from here')).toBe('plain')
  expect(guessLanguage('class A {\npublic:\n  int x;\n};')).toBe('c')
  expect(guessLanguage('class A {\n  void run() { }\n}')).toBe('java')
  expect(guessLanguage('let mut v: Vec<i32> = Vec::new();')).toBe('rust')
  expect(guessLanguage('local x = 1\nif x then print(x) end')).toBe('plain')
  expect(guessLanguage('$a = 1;\necho $a;')).toBe('php')
  expect(guessLanguage('for x in range(3):\n    print(x)')).toBe('python')
  expect(guessLanguage('async def f():\n    pass')).toBe('python')
  expect(guessLanguage('if (a) { b() }')).toBe('javascript')
  expect(guessLanguage('WITH t AS (SELECT 1) SELECT * FROM t')).toBe('sql')
  const from = performance.now()
  guessLanguage(`a${'\n'.repeat(200_000)}b`)
  guessLanguage(`a${' \n\t'.repeat(80_000)}b`)
  expect(performance.now() - from).toBeLessThan(500)
  expect(guessLanguage('interface A { b: string }')).toBe('javascript')
  expect(guessLanguage('# let the user pick\nx = input()\nprint(x)')).toBe('python')
  expect(guessLanguage('int main(void) {\n  return 0;\n}')).toBe('c')
  expect(guessLanguage('fn main() {\n    println!("hi");\n}')).toBe('rust')
  expect(guessLanguage('using System;\nclass P { }')).toBe('java')
  expect(guessLanguage('def add(a, b):  # adds\n    return a + b')).toBe('python')
})

describe('codeSvg', () => {
  const look = {
    language: 'javascript' as const,
    theme: THEMES[0],
    room: 20,
    size: 10,
    numbers: true,
    firstNumber: 9,
    bar: true,
    title: '<a>',
    marked: new Set([10]),
  }
  it('is as wide as its longest line and marks what is asked for', () => {
    const code = 'a\n    bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb\n'
    const { svg, width, lines } = codeSvg(code, look, (text) => text.length * 6)
    expect(lines).toBe(2)
    expect(width).toBe(20 * 2 + 14 * 2 + 45 * 6 + 12 + 13)
    expect(svg.match(/fill-opacity=".16"/g)).toHaveLength(1)
    expect(svg).toContain('>10</text>')
    expect(svg).toContain('&lt;a&gt;')
    expect(svg).not.toMatch(/NaN|undefined/)
  })
  it('takes one endless line, and signs that are none', () => {
    const from = performance.now()
    const { width, svg } = codeSvg(
      `${'a+b;'.repeat(50_000)}\n\ud83d\uffff x`,
      look,
      (text) => text.length * 6,
    )
    expect(performance.now() - from).toBeLessThan(500)
    expect(width).toBeLessThan(2600)
    expect(() => encodeURIComponent(svg)).not.toThrow()
    expect(svg).not.toContain('\uffff')
  })
  it('reads line numbers', () => expect([...readLines('3, 7-5 x 9')]).toEqual([3, 5, 6, 7, 9]))
})

it('uses colours that can be read', () => {
  for (const { name, paper, ink, faint, colours } of THEMES) {
    for (const [what, colour] of Object.entries({ ink, ...colours }))
      expect(
        contrast(readColour(colour)!.rgb, readColour(paper)!.rgb),
        `${name} ${what}`,
      ).toBeGreaterThan(4.5)
    expect(contrast(readColour(faint)!.rgb, readColour(paper)!.rgb), name).toBeGreaterThan(3)
  }
})
