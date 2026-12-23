import { describe, expect, it } from 'vitest'
import { formatCode, minifyCss, type CodeLanguage } from './code'
import { formatSql } from './sql'
import { formatXml, minifyXml, readXml } from './xml'
import { formatYaml } from './yaml'

const tidy = (text: string, language: CodeLanguage) =>
  formatCode(text, { language, indent: '2', width: 80 })

describe('code', () => {
  it('tidies every language it offers', async () => {
    expect(await tidy('const a={b:1}\nif(a)c()', 'js')).toBe('const a = { b: 1 };\nif (a) c();\n')
    expect(await tidy('const f=<T,>(x?:T)=>x', 'ts')).toBe('const f = <T,>(x?: T) => x;\n')
    expect(await tidy('$a:1px;.b{&:hover{top:$a}}', 'scss')).toContain('  &:hover {')
    expect(await tidy('@a:1px;.b{top:@a}', 'less')).toContain('  top: @a;')
    expect(await tidy('<p>a<style>b{c:d}</style></p>', 'html')).toContain('c: d;')
  })

  it('takes the settings', async () => {
    const options = { language: 'js', indent: 'tab', width: 80 } as const
    const made = await formatCode('if(a){b("c")}', {
      ...options,
      semicolons: false,
      singleQuotes: true,
    })
    expect(made).toBe("if (a) {\n\tb('c')\n}\n")
  })

  it('gives the place of a mistake', async () => {
    await expect(tidy('let a = 1\nfoo( a ,', 'js')).rejects.toThrow(/\(line 2, column \d+\)$/)
    await expect(tidy('a{b:c', 'css')).rejects.toThrow('Unclosed block (line 1, column 1)')
  })

  it('changes nothing the second time', async () => {
    const once = await tidy('function a(){return[1,2,{b:"c"}]}', 'js')
    expect(await tidy(once, 'js')).toBe(once)
  })
})

describe('small CSS', () => {
  it.each([
    ['.a { color : red ; top: 0; }', '.a{color:red;top:0}'],
    ['.a :hover , .b > c { }', '.a :hover,.b>c{}'],
    ['a{width:calc( 100% - (2 * 3px) )}', 'a{width:calc( 100% - (2 * 3px) )}'],
    ['a{content:" /* x */  "; /* gone */ }', 'a{content:" /* x */  "}'],
    [':root{--x: ;--y:{ a:b; };--z: a  b }', ':root{--x: ;--y:{ a:b; };--z:a  b}'],
    ['.a/* c */.b{margin:1px/**/2px}', '.a/**/.b{margin:1px/**/2px}'],
    ['a{content:"x /**/ y"}', 'a{content:"x /**/ y"}'],
    ['/*! licence */ a{b:c!important}', '/*! licence */ a{b:c!important}'],
    [
      '@media (min-width : 1px) and (max-width:2px) { a { b : c } }',
      '@media (min-width : 1px) and (max-width:2px){a{b:c}}',
    ],
    [
      'a{background:url(data:image/png;base64,AA==)}',
      'a{background:url(data:image/png;base64,AA==)}',
    ],
    ['.a{ & .b { c : d } &:hover{e:f} }', '.a{& .b{c:d}&:hover{e:f}}'],
  ])('%s', (from, to) => expect(minifyCss(from)).toBe(to))
})

describe('XML', () => {
  it('indents tags and leaves text alone', () => {
    expect(formatXml('<a><b>x  y</b><c><d/></c></a>', '  ')).toBe(
      '<a>\n  <b>x  y</b>\n  <c>\n    <d/>\n  </c>\n</a>\n',
    )
    const mixed = '<p>One <b>two</b> three</p>'
    expect(formatXml(mixed, '  ')).toBe(`${mixed}\n`)
    expect(formatXml('<a xml:space="preserve"> <b/> </a>', ' ')).toContain('> <b/> <')
  })

  it('makes it small without losing text', () => {
    expect(minifyXml('<a>\n  <!-- x -->\n  <b> y </b>\n  <c>  </c>\n</a>\n')).toBe(
      '<a><b> y </b><c>  </c></a>',
    )
  })

  it.each([
    ['<a><b></a>', '</a> is here, but <b> from line 1 is still open (line 1, column 7)'],
    ['<a>\n<b>', '<b> is never closed (line 2, column 1)'],
    ['<a x=1/>', 'The value of x has to be in quotes'],
    ['<a>x & y</a>', '& has to be written as &amp;'],
    ['<a/><b/>', 'only one outermost tag'],
    ['<a>&nbsp;</a>', '&nbsp; is not a name XML knows'],
    ['', 'There is no XML here'],
  ])('refuses %s', (text, message) => expect(() => readXml(text)).toThrow(message))
})

describe('SQL', () => {
  it('lays a query out and keeps text as it is', async () => {
    const made = await formatSql("select a from t where b='x  y' -- hi", {
      kind: 'postgresql',
      words: 'upper',
      indent: '2',
    })
    expect(made).toBe("SELECT\n  a\nFROM\n  t\nWHERE\n  b = 'x  y' -- hi\n")
  })

  it('gives the place of a mistake', async () => {
    const style = { kind: 'sql', words: 'upper', indent: '2' } as const
    await expect(formatSql('select (', style)).rejects.toThrow(/\(line 1, column \d+\)$/)
  })
})

describe('YAML', () => {
  it('evens out the spacing and keeps values and comments as typed', () => {
    expect(formatYaml('a:   1.50 # note\nb:\n    - 12345678901234567890\n    - 0x1F\n', 2)).toBe(
      'a: 1.50 # note\nb:\n  - 12345678901234567890\n  - 0x1F\n',
    )
  })

  it('keeps several documents, anchors and blocks', () => {
    const made = formatYaml('x: &a {k: v}\ny: *a\nz: |\n    one\n     two\n---\nb: 2\n', 2)
    expect(made).toContain('y: *a')
    expect(made).toContain('z: |\n  one\n   two\n')
    expect(made).toContain('---\nb: 2\n')
    expect(formatYaml(made, 2)).toBe(made)
  })

  it('gives the place of a mistake', () => {
    expect(() => formatYaml('a: 1\n b: 2\n', 2)).toThrow(/\(line \d+, column \d+\)$/)
  })
})
