import { describe, expect, it } from 'vitest'
import { bareFormula, makeFormula } from './formula'

describe('formulas', () => {
  it('takes off the signs around them', () => {
    expect(bareFormula(' $$ x^2 $$ ')).toBe('x^2')
    expect(bareFormula('\\[a\\]')).toBe('a')
    expect(bareFormula('$a$ and $b$')).toBe('$a$ and $b$')
    expect(bareFormula('\\$5')).toBe('\\$5')
  })
  it('writes both kinds', async () => {
    const { html, mathml } = await makeFormula('\\frac{a}{b}', { display: true })
    expect(html).toContain('katex-display')
    expect(mathml).toMatch(
      /^<math xmlns="http:\/\/www.w3.org\/1998\/Math\/MathML" display="block">/,
    )
    expect(mathml).toContain('<mfrac>')
  })
  it('writes out the numbers of equations', async () => {
    const { html } = await makeFormula('\\begin{align}a&=b\\\\c&=d\\end{align}', { display: true })
    expect(html.match(/eqn-no">\(\d\)/g)).toEqual(['eqn-no">(1)', 'eqn-no">(2)'])
  })
  it('says what is wrong and where', async () => {
    await expect(makeFormula('\\frac{a', { display: true })).rejects.toThrow(
      /^Unexpected end of input/,
    )
    await expect(makeFormula('a \\nope b', { display: true })).rejects.toThrow(/\\nope/)
  })
  it('lets nothing out and nothing in', async () => {
    for (const bad of [
      '\\href{javascript:alert(1)}{x}',
      '\\url{https://a.b}',
      '\\includegraphics{https://a.b/c.png}',
      '\\htmlData{x=1}{y}',
      '\\text{<img src=x onerror=1>}',
    ]) {
      const { html } = await makeFormula(bad, { display: false }).catch(() => ({ html: '' }))
      expect(html, bad).not.toMatch(/<(?:a|img)[\s>]|javascript:alert\(1\)["']/)
    }
    await expect(makeFormula('\\def\\a{\\a\\a}\\a', { display: false })).rejects.toThrow()
  })
})
