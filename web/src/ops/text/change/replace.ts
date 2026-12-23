import { count, type MadeTable } from '../../dev/made'
import { inPlainLines } from '../lineText'
import { isUnspaced } from '../words'

export interface ReplacePair {
  find: string
  replace: string
}

export interface ReplaceOptions {
  pairs: ReplacePair[]
  /** the finds are patterns, used one after another */
  patterns: boolean
  matchCase: boolean
  wholeWords: boolean
}

export interface Replaced {
  text: string
  total: number
  /** how often each pair was used */
  each: number[]
  table?: MadeTable
}

const SHOWN = 200
const AROUND = 32

export const escapePattern = (text: string) => text.replace(/[\\^$.*+?()[\]{}|/]/g, '\\$&')
const WORD_START = String.raw`(?<![\p{L}\p{M}\p{N}_])`
const WORD_END = String.raw`(?![\p{L}\p{M}\p{N}_])`

/** \n and \t typed into a one-line box mean a new line and a tab. */
export const unescapeBreaks = (text: string) =>
  text.replace(/\\([nrt\\])/g, (_, c: string) => ({ n: '\n', r: '\r', t: '\t' })[c] ?? '\\')

function readPattern(source: string, flags: string): RegExp {
  try {
    // with u, emoji are one sign and \p{…} works; but it refuses some old habits
    return new RegExp(source, `${flags}u`)
  } catch {
    try {
      return new RegExp(source, flags)
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      const problem = message.slice(message.lastIndexOf(': ') + 2).toLowerCase()
      throw new Error(`The pattern ${source} has a mistake: ${problem}`, { cause: err })
    }
  }
}

/** What is wrong with the pairs, or nothing. Quick, so the page can ask as you type. */
export function pairProblem({ pairs, patterns }: ReplaceOptions): string | undefined {
  if (!patterns) return undefined
  for (const { find } of pairs) {
    if (!find) continue
    try {
      readPattern(find, 'g')
    } catch (err) {
      return (err as Error).message
    }
  }
}

/** é may be one sign or two, and nobody can see which. */
function written(find: string): string {
  const forms = new Set([find, find.normalize('NFC'), find.normalize('NFD')])
  return `(?:${[...forms].map((form) => escapePattern(form).replaceAll("'", "['’]")).join('|')})${/\p{L}$/u.test(find) ? '(?![\\u0300-\\u036f])' : ''}`
}

const show = (text: string) => text.replace(/\r?\n/g, '⏎').replace(/\t/g, '⇥')

export function replaceText(source: string, options: ReplaceOptions): Replaced {
  const { matchCase, wholeWords, patterns } = options
  const pairs = options.pairs.map((pair, i) => ({ ...pair, i })).filter(({ find }) => find)
  const each = options.pairs.map(() => 0)
  const flags = `gm${matchCase ? '' : 'i'}`
  const rows: string[][] = []
  let total = 0

  const work = (given: string) => {
    let text = given
    const run = (regex: RegExp, become: (found: RegExpMatchArray) => [string, number]) => {
      let made = ''
      let done = 0
      let line = 1
      let counted = 0
      for (const found of text.matchAll(regex)) {
        const [next, pair] = become(found)
        const from = found.index!
        const to = from + found[0].length
        if (rows.length < SHOWN) {
          for (; counted < from; counted++) if (text[counted] === '\n') line++
          const lineStart = text.lastIndexOf('\n', from - 1) + 1
          const lineEnd = text.indexOf('\n', to)
          const before = text.slice(Math.max(lineStart, from - AROUND), from)
          const after = text.slice(to, Math.min(lineEnd < 0 ? text.length : lineEnd, to + AROUND))
          rows.push([
            line.toLocaleString('en'),
            show(before + found[0] + after),
            show(before + next + after),
          ])
        }
        made += text.slice(done, from) + next
        done = to
        total++
        each[pair]++
      }
      text = made + text.slice(done)
    }

    if (patterns) {
      for (const { find, replace, i } of pairs) {
        const source = wholeWords ? `${WORD_START}(?:${find})${WORD_END}` : find
        const regex = readPattern(source, flags)
        const template = unescapeBreaks(replace)
        const fixed = !template.includes('$')
        run(regex, (found) => [fixed ? template : expand(template, found), i])
      }
    } else {
      // all at once, so that what one pair wrote is not found by the next one
      const key = (find: string) => (matchCase ? find : find.toLowerCase())
      const byFind = new Map<string, (typeof pairs)[number]>()
      for (const pair of pairs) if (!byFind.has(key(pair.find))) byFind.set(key(pair.find), pair)
      const wanted = [...byFind.values()].sort((a, b) => b.find.length - a.find.length)
      if (wanted.length) {
        const groups = wanted.map(({ find }) => {
          // a sign such as $ has no word around it to be the end of
          const start =
            wholeWords && /^[\p{L}\p{M}\p{N}_]/u.test(find) && !isUnspaced(find[0])
              ? WORD_START
              : ''
          const end =
            wholeWords && /[\p{L}\p{M}\p{N}_]$/u.test(find) && !isUnspaced(find.slice(-1))
              ? WORD_END
              : ''
          return `(${start}${written(find)}${end})`
        })
        run(new RegExp(groups.join('|'), `${flags}u`), (found) => {
          const pair = wanted[found.slice(1).findIndex((group) => group !== undefined)]
          return [pair.replace, pair.i]
        })
      }
    }
    return text
  }

  const text = inPlainLines(source, work)
  if (!patterns) {
    // a pair that says the same as an earlier one was found just as often
    const same = (find: string) => (matchCase ? find : find.toLowerCase())
    for (const { find, i } of pairs)
      each[i] = each[pairs.find((p) => same(p.find) === same(find))!.i]
  }
  return {
    text,
    total,
    each,
    table: total
      ? { label: 'What changes', names: ['Line', 'Before', 'After'], rows, total }
      : undefined,
  }
}

/** $1, $<name>, $& and $$ the way the browser itself fills them in. */
function expand(template: string, found: RegExpMatchArray): string {
  return template.replace(
    /\$(?:(\$)|(&)|(`)|(')|(\d\d?)|<([^>]*)>)/g,
    (whole, dollar, all, before, after, digits: string, name: string) => {
      if (dollar) return '$'
      if (all) return found[0]
      if (before) return found.input!.slice(0, found.index)
      if (after) return found.input!.slice(found.index! + found[0].length)
      if (name !== undefined) return found.groups ? (found.groups[name] ?? '') : whole
      const groups = found.length - 1
      if (Number(digits) >= 1 && Number(digits) <= groups) return found[Number(digits)] ?? ''
      // $12 with only one group is $1 and then a 2
      const first = Number(digits[0])
      if (digits.length === 2 && first >= 1 && first <= groups)
        return (found[first] ?? '') + digits[1]
      return whole
    },
  )
}

export const replacedFacts = ({ total }: Replaced) =>
  total ? `${count(total, 'change')}` : 'Nothing to change'
