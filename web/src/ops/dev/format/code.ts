import type { Options, Plugin } from 'prettier'
import { mistake } from '../made'
import { quoteAttributes } from './html'

export type CodeLanguage = 'js' | 'ts' | 'html' | 'css' | 'scss' | 'less'

export interface CodeOptions {
  language: CodeLanguage
  /** spaces to a step, or a tab */
  indent: '2' | '4' | 'tab'
  /** lines are kept shorter than this where they can be */
  width: number
  semicolons?: boolean
  singleQuotes?: boolean
}

const PARSERS: Record<CodeLanguage, string> = {
  js: 'babel',
  ts: 'typescript',
  html: 'html',
  css: 'css',
  scss: 'scss',
  less: 'less',
}

/** Each language's reader is large, so only the ones asked for are fetched. */
async function pluginsFor(language: CodeLanguage): Promise<Plugin[]> {
  const estree = () => import('prettier/plugins/estree')
  const babel = () => import('prettier/plugins/babel')
  const postcss = () => import('prettier/plugins/postcss')
  const wanted = {
    js: [babel, estree],
    ts: [() => import('prettier/plugins/typescript'), estree],
    html: [() => import('prettier/plugins/html'), babel, estree, postcss],
    css: [postcss],
    scss: [postcss],
    less: [postcss],
  }[language]
  const loaded = await Promise.all(wanted.map((load) => load()))
  return loaded.map((each) => ('default' in each ? each.default : each) as Plugin)
}

export async function formatCode(text: string, options: CodeOptions): Promise<string> {
  const [{ format }, plugins] = await Promise.all([
    import('prettier/standalone'),
    pluginsFor(options.language),
  ])
  const settings: Options = {
    parser: PARSERS[options.language],
    plugins,
    printWidth: options.width,
    tabWidth: options.indent === 'tab' ? 2 : Number(options.indent),
    useTabs: options.indent === 'tab',
    semi: options.semicolons ?? true,
    singleQuote: options.singleQuotes ?? false,
    endOfLine: 'auto',
  }
  const quoted = options.language === 'html' ? quoteAttributes(text) : text
  if (quoted !== text) {
    try {
      return joinEndings(await format(quoted, settings))
    } catch {
      // the mistake is looked for in the page as it was given, for its place
    }
  }
  const [marked, mark] = markEscapes(text, options.language)
  try {
    const made = (await format(marked, settings)).replaceAll(mark, '')
    return options.language === 'html' ? joinEndings(made) : made
  } catch (err) {
    throw readable(err)
  }
}

/** Outlook only knows the end of its own comments when it is in one piece. */
const joinEndings = (html: string) => html.replace(/<!\s+\[endif\]\s*--\s*>/g, '<![endif]-->')

/**
 * In ".\\31  .b" the first space ends the code and the second one means "inside".
 * The formatter makes one of the two, so a word is held between them meanwhile.
 */
function markEscapes(text: string, language: CodeLanguage): [marked: string, mark: string] {
  let mark = 'keptapart'
  while (text.includes(mark)) mark += 'x'
  if (!/css|less/.test(language)) return [text, mark]
  return [text.replace(/(\\[\da-f]{1,6}[ \t])(?=[ \t]+[^\s{,])/gi, `$1${mark}`), mark]
}

/** The library's message comes with a drawing of the code; the page has its own. */
function readable(err: unknown): Error {
  if (!(err instanceof Error)) return new Error(String(err))
  const at = (err as { loc?: { start?: { line: number; column: number } } }).loc?.start
  const [first] = err.message.split('\n')
  const problem = first.replace(/\s*\(\d+:\d+\)\s*$/, '').replace(/^\w*Error:\s*/, '')
  return at ? mistake(problem, at.line, at.column) : new Error(problem)
}

/**
 * CSS without what a browser does not need. Only spaces that never carry
 * meaning go: "a :hover" and "a:hover" are different, calc() needs its spaces,
 * and a custom property may hold anything at all.
 */
export function minifyCss(text: string): string {
  let out = ''
  let part = ''
  /** strings and url() are put aside, so nothing inside them is touched */
  const kept: string[] = []
  const keep = (whole: string) => {
    kept.push(whole)
    return `\u0000${kept.length - 1}\u0000`
  }
  const restore = (value: string) => value.replace(/\0(\d+)\0/g, (_, i: string) => kept[Number(i)])

  const token =
    // oxlint-disable-next-line no-control-regex -- the marks put in by keep()
    /\/\*[\s\S]*?(?:\*\/|$)|"(?:\\[\s\S]|[^"\\])*"|'(?:\\[\s\S]|[^'\\])*'|url\(\s*(?:\\[\s\S]|[^"')\\\s][^)\\]*)*\)|\\[\da-f]{1,6}\s?|\\[\s\S]|[{};()[\]]|[^/"'{};()[\]\\u]+|[\s\S]/gi
  let depth = 0
  /** open braces inside the value of a custom property, as in --a: { b: c } */
  let braces = 0

  const tidy = (value: string) => value.replace(/\s+/g, ' ').trim()
  const declaration = (raw: string) => {
    const at = raw.indexOf(':')
    if (at < 0) return tidy(raw)
    const name = raw.slice(0, at).trim()
    const value = raw.slice(at + 1)
    // an empty custom property still needs its one space to count as set
    if (name.startsWith('--')) return `${name}:${value.trim() || ' '}`
    return `${name}:${tidy(value)
      .replace(/ ?, ?/g, ',')
      .replace(/ ?! ?important$/i, '!important')}`
  }
  const selector = (raw: string) => {
    const made = tidy(raw).replace(/ ?, ?/g, ',')
    return made.startsWith('@') ? made : made.replace(/ ?> ?/g, '>')
  }

  for (const [each] of text.matchAll(token)) {
    if (each.startsWith('/*')) {
      // licence notes are marked with ! and are meant to stay
      if (each.startsWith('/*!')) part += keep(each)
      // it may be all that keeps two words apart, though it is not a space
      else if (/[^\s;{},:([>]$/.test(part)) part += '\u0001'
      continue
    }
    if (/^(["']|url\(|\\)/i.test(each) && each.length > 1) {
      part += keep(each)
      continue
    }
    if (each === '(' || each === '[') depth++
    if (each === ')' || each === ']') depth = Math.max(0, depth - 1)
    if (each === '{' && (braces || /^\s*--[^:]*:/.test(part))) braces++
    else if (each === '}' && braces) {
      braces--
      part += each
      continue
    }
    // inside brackets ; and {} are only text, as in url(data:a;b)
    if (depth || braces || !/[{};]/.test(each)) {
      part += each
      continue
    }
    if (each === '{') out += `${selector(part)}{`
    else {
      const made = /^\s*@/.test(part) ? tidy(part) : declaration(part)
      if (each === ';') out += made ? `${made};` : ''
      else {
        if (made) out += made
        else if (out.endsWith(';')) out = out.slice(0, -1)
        out += '}'
      }
    }
    part = ''
  }
  const rest = /^\s*@/.test(part) ? tidy(part) : declaration(part)
  // where two words would now touch, the empty comment stays
  // oxlint-disable-next-line no-control-regex -- the marks put in above
  const parted = (out + rest).replace(/\u0001(?=([\s\S]?))/g, (_, next: string) =>
    /[^\s;{},:)\]>!]/.test(next) ? '/**/' : '',
  )
  return restore(parted).trim()
}
