/** Splits code into coloured pieces, well enough for a picture and with no claim to be a compiler. */

export type CodeLanguage =
  | 'javascript'
  | 'python'
  | 'java'
  | 'c'
  | 'go'
  | 'rust'
  | 'php'
  | 'html'
  | 'css'
  | 'json'
  | 'sql'
  | 'bash'
  | 'yaml'
  | 'plain'

export const CODE_LANGUAGES: { value: CodeLanguage; label: string }[] = [
  { value: 'javascript', label: 'JavaScript, TypeScript' },
  { value: 'python', label: 'Python' },
  { value: 'java', label: 'Java, Kotlin, C#' },
  { value: 'c', label: 'C, C++' },
  { value: 'go', label: 'Go' },
  { value: 'rust', label: 'Rust' },
  { value: 'php', label: 'PHP' },
  { value: 'html', label: 'HTML, XML' },
  { value: 'css', label: 'CSS' },
  { value: 'json', label: 'JSON' },
  { value: 'sql', label: 'SQL' },
  { value: 'bash', label: 'Shell' },
  { value: 'yaml', label: 'YAML' },
  { value: 'plain', label: 'Without colours' },
]

export type PieceKind =
  'plain' | 'comment' | 'string' | 'number' | 'keyword' | 'name' | 'type' | 'sign'

export interface Piece {
  text: string
  kind: PieceKind
}

const words = (text: string) => new Set(text.split(' '))

const KEYWORDS: Partial<Record<CodeLanguage, Set<string>>> = {
  javascript: words(
    'abstract as async await break case catch class const continue debugger declare default delete do else enum export extends false finally for from function get if implements import in infer instanceof interface keyof let namespace new null of private protected public readonly return satisfies set static super switch this throw true try type typeof undefined var void while with yield',
  ),
  python: words(
    'False None True and as assert async await break case class continue def del elif else except finally for from global if import in is lambda match nonlocal not or pass raise return self try while with yield',
  ),
  java: words(
    'abstract as async await base boolean break byte case catch char class const continue data default do double else enum extends false final finally float for foreach fun if implements import in instanceof int interface internal is let long namespace new null object out override package private protected public readonly record return sealed short static string struct super switch synchronized this throw throws true try using val var virtual void volatile when where while yield',
  ),
  c: words(
    'alignas alignof auto bool break case catch char class const constexpr continue default delete do double else enum explicit extern false float for friend goto if inline int long mutable namespace new noexcept nullptr operator override private protected public register return short signed sizeof static struct switch template this throw true try typedef typename union unsigned using virtual void volatile while',
  ),
  go: words(
    'any bool break byte case chan const continue default defer else error fallthrough false float64 for func go goto if import int int64 interface map nil package range return rune select string struct switch true type var',
  ),
  rust: words(
    'as async await bool break const continue crate dyn else enum extern false fn for if impl in let loop match mod move mut pub ref return self static str struct super trait true type u8 u32 u64 i32 i64 f64 usize unsafe use where while',
  ),
  php: words(
    'abstract and array as break case catch class clone const continue declare default do echo else elseif empty extends false final finally fn for foreach function global if implements include instanceof interface isset match namespace new null or print private protected public readonly require return static switch throw trait true try unset use var while yield',
  ),
  json: words('true false null'),
  yaml: words('true false null yes no on off'),
  bash: words(
    'case do done elif else esac exit export fi for function if in local read return select set shift source then time until while alias cd echo',
  ),
  sql: words(
    'add all alter and as asc begin between by case check column commit constraint create cross database default delete desc distinct drop else end exists false foreign from full group having if in index inner insert into is join key left like limit not null offset on or order outer over partition primary references replace returning right rollback select set table then true union unique update using values view when where with',
  ),
}

/** What a comment and a text look like, one pattern each, tried in this order. */
const COMMENT: Partial<Record<CodeLanguage, string>> = {
  javascript: '\\/\\/[^\\n]*|\\/\\*[\\s\\S]*?(?:\\*\\/|$)',
  java: '\\/\\/[^\\n]*|\\/\\*[\\s\\S]*?(?:\\*\\/|$)',
  c: '\\/\\/[^\\n]*|\\/\\*[\\s\\S]*?(?:\\*\\/|$)|^[ \\t]*#[ \\t]*\\w+',
  go: '\\/\\/[^\\n]*|\\/\\*[\\s\\S]*?(?:\\*\\/|$)',
  rust: '\\/\\/[^\\n]*|\\/\\*[\\s\\S]*?(?:\\*\\/|$)',
  php: '\\/\\/[^\\n]*|#(?!\\[)[^\\n]*|\\/\\*[\\s\\S]*?(?:\\*\\/|$)',
  css: '\\/\\*[\\s\\S]*?(?:\\*\\/|$)',
  python: '#[^\\n]*',
  bash: '(?<![^\\s;])#[^\\n]*',
  yaml: '(?<!\\S)#[^\\n]*',
  sql: '--[^\\n]*|\\/\\*[\\s\\S]*?(?:\\*\\/|$)',
}
const QUOTED = '"(?:[^"\\\\\\n]|\\\\[\\s\\S])*"?|\'(?:[^\'\\\\\\n]|\\\\[\\s\\S])*\'?'
const STRING: Partial<Record<CodeLanguage, string>> = {
  javascript: `\`(?:[^\`\\\\]|\\\\[\\s\\S])*\`?|${QUOTED}|(?<=[=(,:[!&|?{};\\n]\\s*|return\\s+|^\\s*)\\/(?![*/])(?:[^\\/\\\\\\n[]|\\\\.|\\[(?:[^\\]\\\\\\n]|\\\\.)*\\])+\\/[a-z]*`,
  python: `[rbfuRBFU]{0,2}(?:"""[\\s\\S]*?(?:"""|$)|'''[\\s\\S]*?(?:'''|$)|${QUOTED})`,
  go: `\`[^\`]*\`?|${QUOTED}`,
  // a lifetime such as 'a is no text
  rust: `"(?:[^"\\\\]|\\\\[\\s\\S])*"?|'(?:[^'\\\\\\n]|\\\\.[^']*)'`,
  sql: `'(?:[^']|'')*'?|"[^"\\n]*"?|\`[^\`\\n]*\`?`,
  plain: '(?!)',
}

const NUMBER =
  '\\b(?:0[xXbBoO][\\da-fA-F_]+|\\d[\\d_]*(?:\\.\\d[\\d_]*)?(?:[eE][+-]?\\d+)?)[a-zA-Z%]*'

function general(code: string, language: CodeLanguage): Piece[] {
  const comment = COMMENT[language] ?? '(?!)'
  const string = STRING[language] ?? QUOTED
  const word =
    language === 'css'
      ? '[@#.$]?-*[\\p{L}_][\\p{L}\\p{N}_-]*|#[\\da-fA-F]{3,8}\\b'
      : '[@$]?[\\p{L}_][\\p{L}\\p{N}_]*'
  const pattern = new RegExp(
    `(${comment})|(${string})|(${language === 'css' ? '-?' : ''}${NUMBER})|(${word})|(\\s+)|([^\\s])`,
    'gmu',
  )
  const own = KEYWORDS[language]
  const out: Piece[] = []
  for (const found of code.matchAll(pattern)) {
    const [text, isComment, isString, isNumber, isWord, isSpace] = found
    const after = code.slice(found.index + text.length)
    let kind: PieceKind = 'sign'
    if (isComment !== undefined)
      kind = language === 'c' && /^\s*#/.test(text) ? 'keyword' : 'comment'
    else if (isString !== undefined) {
      // in JSON and YAML the name of a value is not a value
      kind = (language === 'json' || language === 'yaml') && /^\s*:/.test(after) ? 'name' : 'string'
    } else if (isNumber !== undefined) kind = 'number'
    else if (isSpace !== undefined) kind = 'plain'
    else if (isWord !== undefined) {
      const plain = language === 'sql' ? text.toLowerCase() : text
      const member = /[.>]$/.test(code.slice(0, found.index).slice(-1)) && language !== 'css'
      if (language === 'css') {
        kind = /^@/.test(text)
          ? 'keyword'
          : /^#[\da-fA-F]{3,8}$/.test(text) && !/^[^;{}]*\{/.test(after)
            ? 'number'
            : /^\s*:(?!:)/.test(after) && !/^[^;}]*\{/.test(after)
              ? 'name'
              : /^[^;}]*\{/.test(after)
                ? 'type'
                : 'plain'
      } else if (own?.has(plain) && !(member && language !== 'bash')) kind = 'keyword'
      else if (language === 'yaml' && /^\s*:(?:\s|$)/.test(after)) kind = 'name'
      else if (text.startsWith('@')) kind = 'type'
      else if (/^\s*\(/.test(after) || (language === 'rust' && /^!/.test(after))) kind = 'name'
      else if (/^\p{Lu}/u.test(text) && language !== 'sql' && language !== 'bash') kind = 'type'
      else kind = 'plain'
    }
    out.push({ text, kind })
  }
  return out
}

function markup(code: string): Piece[] {
  const out: Piece[] = []
  const pattern =
    /(<!--[\s\S]*?(?:-->|$))|(<[!?/]?[\w:-]+)((?:\s+[^\s=>/"']+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?|\s+|\/(?!>))*)(\s*[/?]?>)?|([^<]+|<)/g
  let inside: string | undefined
  for (const [, comment, open, attributes, close, text] of code.matchAll(pattern)) {
    if (comment) out.push({ text: comment, kind: 'comment' })
    else if (open) {
      const [, start, name] = /^(<[!?/]?)(.*)$/.exec(open)!
      out.push({ text: start, kind: 'sign' }, { text: name, kind: 'keyword' })
      for (const [part, , equals, value] of attributes.matchAll(
        /(\s+|[^\s=]+)(?:(\s*=\s*)("[^"]*"|'[^']*'|[^\s]+))?/g,
      )) {
        const key =
          value === undefined ? part : part.slice(0, part.length - equals.length - value.length)
        out.push({ text: key, kind: key.trim() ? 'name' : 'plain' })
        if (value !== undefined)
          out.push({ text: equals, kind: 'sign' }, { text: value, kind: 'string' })
      }
      if (close) out.push({ text: close, kind: 'sign' })
      inside = start === '<' && /^(?:script|style)$/i.test(name) ? name.toLowerCase() : undefined
    } else if (text) {
      if (inside) out.push(...general(text, inside === 'style' ? 'css' : 'javascript'))
      else out.push({ text, kind: 'plain' })
    }
  }
  return out
}

/** Line by line. The pieces of each line together are exactly that line. */
export function colourCode(code: string, language: CodeLanguage): Piece[][] {
  const clean = code.replace(/\r\n?/g, '\n').replace(/\t/g, '    ')
  const pieces: Piece[] =
    language === 'plain'
      ? [{ text: clean, kind: 'plain' }]
      : language === 'html'
        ? markup(clean)
        : general(clean, language)
  const lines: Piece[][] = [[]]
  for (const { text, kind } of pieces) {
    text.split('\n').forEach((part, i) => {
      if (i) lines.push([])
      if (!part) return
      const line = lines.at(-1)!
      // neighbours of one colour are one piece, which keeps the picture small
      if (line.at(-1)?.kind === kind) line.at(-1)!.text += part
      else line.push({ text: part, kind })
    })
  }
  return lines
}

type Clue = [language: CodeLanguage, ...signs: RegExp[]]

/** Looked at in this order; all signs of a line have to be there. */
const CLUES: Clue[] = [
  ['php', /^\s*<\?php/],
  ['html', /^\s*(?:<!--|<!doctype|<\?xml|<[a-z][\w-]*[\s/>])/i],
  ['bash', /^#!.*\b(?:ba|z|k)?sh\b/],
  ['c', /^\s*#\s*include\b/m],
  ['c', /\bstd::|\b(?:public|private|protected):\s*$/m],
  ['rust', /\blet mut\b|\bprintln!/],
  ['rust', /\bfn \w+/, /->|let |&mut|::|\bfn main\b/],
  ['go', /^package \w+\s*$/m, /\bfunc\b/],
  ['java', /^using [\w.]+;/m],
  ['java', /\b(?:public|private) (?:static |final )*(?:class|void|int|String)\b/],
  ['java', /\bSystem\.out\b|\bfun \w+\(/],
  ['java', /\bclass \w+[^{;\n]*\{/, /\b(?:void|String|boolean|int|double) \w+\s*[(=;]/],
  ['c', /^\s*(?:static )?(?:int|void|char|float|double)\s+\*?\w+\s*\([^)\n]*\)\s*\{/m],
  ['python', /^\s*(?:async )?def \w+\(.*\).*:\s*(?:#.*)?$/m],
  ['python', /^\s*(?:class \w+.*|for .+ in .+|while .+|if .+|elif .+|with .+ as .+):\s*(?:#.*)?$/m],
  ['python', /^(?:import \w+(?: as \w+)?|from [\w.]+ import .+)$/m],
  [
    'sql',
    /^\s*(?:select|insert into|update \w+ set|create (?:table|view|index)|delete from|with \w+ as)\b/i,
    /\b(?:from|values|set|table|view|index|select)\b/i,
  ],
  ['php', /^\s*\$\w+\s*=[^\n]*;\s*$/m],
  ['javascript', /^\s*(?:export )?(?:interface|enum|type) \w+[^\n]*[{=]/m],
  ['css', /^\s*@(?:media|import|keyframes|font-face|supports|layer)\b/m],
  ['css', /^[^{}\n;=()]+\{\s*[\w-]+\s*:[^;{}]+;?\s*[\w}-]/m],
  ['javascript', /[{}();=]/, /\b(?:const|let|var|function|import|export)\b|\bconsole\.|=>|\)\s*\{/],
  ['bash', /^\s*(?:sudo|npm|git|cd|echo|curl|apt|mkdir|export \w+=)\b/m],
]

/** A fair guess, for code that is pasted. */
export function guessLanguage(all: string): CodeLanguage {
  if (/^\s*[[{]/.test(all)) {
    try {
      JSON.parse(all)
      return 'json'
    } catch {
      // only looks like it
    }
  }
  // the start says enough, and empty lines say nothing
  const code = all
    .slice(0, 20_000)
    .split('\n')
    .filter((line) => line.trim())
    .join('\n')
    .slice(0, 6000)
  // Lua says local where others say let, and is not among those that are coloured here
  if (/^\s*local \w+/m.test(code) && /\bend\b/.test(code)) return 'plain'
  // words of a comment say nothing about the language around them
  const bare = code.replace(/^\s*#(?!\s*include|!).*$/gm, '')
  const found = CLUES.find(([, ...signs]) => signs.every((sign) => sign.test(bare)))
  if (found) return found[0]
  if (bare !== code && /\bprint\(|^\w+\s*=/m.test(bare)) return 'python'
  if (/^[\w-]+:(?:\s|$)/m.test(bare) && !/;\s*$/m.test(bare)) return 'yaml'
  return 'plain'
}
