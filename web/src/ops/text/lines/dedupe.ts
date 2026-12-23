export interface DedupeLinesOptions {
  keep: 'first' | 'last'
  /** every line once, only lines that repeat, or only lines that never do */
  show: 'once' | 'repeated' | 'single'
  ignoreCase: boolean
  /** spaces around a line, and how many are between its words, do not matter */
  ignoreSpaces: boolean
  /** put how often a line was there in front of it */
  counts: boolean
  /** empty lines count as repeats of each other too */
  blanks: boolean
}

export interface DedupedLines {
  lines: string[]
  removed: number
  /** different lines that were there more than once */
  repeated: number
}

export function dedupeLines(lines: string[], options: DedupeLinesOptions): DedupedLines {
  const key = (line: string) => {
    let made = line.normalize('NFC')
    if (options.ignoreSpaces) made = made.trim().replace(/\s+/g, ' ')
    if (options.ignoreCase) made = made.toLowerCase()
    return made
  }
  const seen = new Map<string, { count: number; at: number }>()
  const keys = lines.map(key)
  keys.forEach((each, i) => {
    const known = seen.get(each)
    if (!known) seen.set(each, { count: 1, at: i })
    else {
      known.count++
      if (options.keep === 'last') known.at = i
    }
  })
  const spare = (line: string) => !options.blanks && !line.trim()
  const out: string[] = []
  lines.forEach((line, i) => {
    if (spare(line)) {
      // gaps between groups are layout; in a list of repeats they would be noise
      if (options.show === 'once') out.push(line)
      return
    }
    const { count, at } = seen.get(keys[i])!
    if (at !== i) return
    if (options.show === 'repeated' && count < 2) return
    if (options.show === 'single' && count > 1) return
    out.push(options.counts ? `${count}\t${line}` : line)
  })
  let repeated = 0
  for (const [text, { count }] of seen) if (count > 1 && (options.blanks || text.trim())) repeated++
  return { lines: out, removed: lines.length - out.length, repeated }
}
