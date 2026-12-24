import type { KatexOptions } from 'katex'

export interface FormulaLook {
  /** by itself on a line, and not within a sentence */
  display: boolean
}

export interface Formula {
  html: string
  mathml: string
}

/** What a formula may not do: open links, fetch pictures or grow without end. */
const OPTIONS: KatexOptions = {
  throwOnError: true,
  trust: false,
  strict: false,
  maxExpand: 500,
  maxSize: 50,
}

/** People paste formulas with the signs that stand around them in a text. */
export function bareFormula(text: string): string {
  const clean = text.trim()
  for (const [open, close] of [
    ['$$', '$$'],
    ['\\[', '\\]'],
    ['\\(', '\\)'],
    ['$', '$'],
  ]) {
    if (
      clean.length >= open.length + close.length &&
      clean.startsWith(open) &&
      clean.endsWith(close)
    ) {
      const inside = clean.slice(open.length, clean.length - close.length)
      // $a$ and $b$ are two, with words between
      if (!inside.includes('$')) return inside.trim()
    }
  }
  return clean
}

/**
 * The numbers of equations are left to the style sheet, which goes on counting
 * from one formula to the next. Written out they begin at 1, and can be copied.
 */
function numbered(html: string): string {
  let count = 0
  return html.replace(
    /<span class="eqn-num"><\/span>/g,
    () => `<span class="eqn-no">(${++count})</span>`,
  )
}

export async function makeFormula(text: string, { display }: FormulaLook): Promise<Formula> {
  const { default: katex } = await import('katex')
  const formula = bareFormula(text)
  try {
    const options = { ...OPTIONS, displayMode: display }
    return {
      html: numbered(katex.renderToString(formula, options)),
      mathml: /<math[\s\S]*<\/math>/.exec(
        katex.renderToString(formula, { ...options, output: 'mathml' }),
      )![0],
    }
  } catch (err) {
    throw new Error(formulaProblem(err), { cause: err })
  }
}

/** KaTeX marks the place with lines under letters, which few fonts have. */
export function formulaProblem(err: unknown): string {
  const said = err instanceof Error ? err.message : String(err)
  const clean = said
    .replace(/^KaTeX parse error:\s*/, '')
    .replace(/\u0332/g, '')
    .replace(/ at position (\d+): ([\s\S]*)$/, ', at sign $1: $2')
    .replace(/ at end of input: ([\s\S]*)$/, ', at its end: $1')
  return clean.slice(0, 300)
}
