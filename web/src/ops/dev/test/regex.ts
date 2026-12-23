/** Everything the regex tester shows. Runs in a worker with a time limit. */

export interface RegexInput {
  pattern: string
  flags: string
  text: string
  /** what each match becomes; left out, nothing is replaced */
  replace?: string
}

export interface RegexMatch {
  start: number
  end: number
  text: string
  /** by number and then by name; undefined where the group took no part */
  groups: { name: string; text?: string }[]
}

export interface RegexResult {
  total: number
  matches: RegexMatch[]
  replaced?: string
  /** counting stopped here, there may be more */
  capped: boolean
}

const SHOWN = 500
const MOST = 1_000_000

export function testRegex({ pattern, flags, text, replace }: RegexInput): RegexResult {
  let regex: RegExp
  try {
    regex = new RegExp(pattern, flags)
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    // "Invalid regular expression: /(/: Unterminated group" says it all at the end
    const problem = message.slice(message.lastIndexOf(': ') + 2)
    throw new Error(`The pattern has a mistake: ${problem.toLowerCase()}`, { cause: err })
  }
  // g only decides how many are found, so searching always goes on from match to match
  const every = new RegExp(regex.source, flags.includes('g') ? flags : `${flags}g`)
  const matches: RegexMatch[] = []
  let total = 0
  for (const found of text.matchAll(every)) {
    total++
    if (matches.length < SHOWN) {
      const names = Object.entries(found.groups ?? {})
      matches.push({
        start: found.index,
        end: found.index + found[0].length,
        text: found[0],
        groups: [
          ...found.slice(1).map((value, i) => ({ name: String(i + 1), text: value })),
          ...names.map(([name, value]) => ({ name, text: value as string | undefined })),
        ],
      })
    }
    if (!flags.includes('g') || total >= MOST) break
  }
  return {
    total,
    matches,
    replaced: replace === undefined ? undefined : text.replace(regex, unescapeReplace(replace)),
    capped: total >= MOST,
  }
}

/** \n and \t in the replacement mean a new line and a tab, as people expect. */
const unescapeReplace = (text: string) =>
  text.replace(/\\([nrt\\])/g, (_, c: string) => ({ n: '\n', r: '\r', t: '\t' })[c] ?? '\\')

export const REGEX_FLAGS = [
  { flag: 'g', label: 'Find all, not only the first' },
  { flag: 'i', label: 'Capitals and small letters are the same' },
  { flag: 'm', label: '^ and $ match at every line' },
  { flag: 's', label: '. matches line breaks too' },
  { flag: 'u', label: 'Read emoji and \\p{…} properly' },
  { flag: 'y', label: 'Only right after the last match' },
]

export interface ReadyPattern {
  name: string
  pattern: string
  flags: string
  sample: string
}

export const READY_PATTERNS: ReadyPattern[] = [
  {
    name: 'Email address',
    pattern: String.raw`[\w.+-]+@[\w-]+(?:\.[\w-]+)+`,
    flags: 'g',
    sample: 'Write to asha@example.com or sales+june@mail.example.org, not to @example.',
  },
  {
    name: 'Web address',
    pattern: String.raw`https?:\/\/[^\s<>"']+[^\s<>"'.,;:!?)]`,
    flags: 'gi',
    sample: 'See https://example.com/a?b=1, and http://example.org/path.',
  },
  {
    name: 'Date, 2026-12-31',
    pattern: String.raw`\b(?<year>\d{4})-(?<month>0[1-9]|1[0-2])-(?<day>0[1-9]|[12]\d|3[01])\b`,
    flags: 'g',
    sample: 'From 2026-01-15 to 2026-02-28, but not 2026-13-01.',
  },
  {
    name: 'Time, 24 hours',
    pattern: String.raw`\b([01]?\d|2[0-3]):([0-5]\d)(?::([0-5]\d))?\b`,
    flags: 'g',
    sample: 'Doors at 18:30, start 19:05:00, never 25:00.',
  },
  {
    name: 'IPv4 address',
    pattern: String.raw`\b(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)(?:\.(?!$)|\b)){4}\b`,
    flags: 'g',
    sample: 'From 192.168.0.1 and 10.0.0.255, not 300.1.1.1',
  },
  {
    name: 'Hex colour',
    pattern: String.raw`#(?:[\da-f]{8}|[\da-f]{6}|[\da-f]{3,4})\b`,
    flags: 'gi',
    sample: 'color: #ff8800; background: #FFF; border: #11223344',
  },
  {
    name: 'UUID',
    pattern: String.raw`\b[\da-f]{8}-[\da-f]{4}-[1-8][\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}\b`,
    flags: 'gi',
    sample: 'id=f81d4fae-7dec-41d0-a765-00a0c91e6bf6',
  },
  {
    name: 'Number, with commas or decimals',
    pattern: String.raw`-?\b\d{1,3}(?:,\d{3})+(?:\.\d+)?\b|-?\b\d+(?:\.\d+)?\b`,
    flags: 'g',
    sample: '1,250.50 paid, 3 left, -7.25 owed',
  },
  {
    name: 'Hashtag',
    pattern: String.raw`#[\p{L}\p{M}\p{N}_]+`,
    flags: 'gu',
    sample: 'Morning #coffee in #दिल्ली',
  },
  {
    name: 'Same word twice',
    pattern: String.raw`\b(\w+)\s+\1\b`,
    flags: 'gi',
    sample: 'This is is a sentence with the the same words.',
  },
  {
    name: 'Spaces at the end of a line',
    pattern: String.raw`[ \t]+$`,
    flags: 'gm',
    sample: 'one  \ntwo\nthree\t',
  },
  {
    name: 'HTML tag',
    pattern: String.raw`<\/?([a-z][\w-]*)(?:\s[^<>]*|\/)?>`,
    flags: 'gi',
    sample: '<p class="a">Hello <b>there</b><br/></p>',
  },
]
