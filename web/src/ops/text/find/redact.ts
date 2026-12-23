import { count } from '../../dev/made'
import { findHidden } from '../../dev/encode/unicode'
import { isUnspaced } from '../words'
import { findDates } from './dates'
import { detect, type Find, type Kind } from './detect'
import { foldText, type Evened } from './even'

export type RedactKind = Exclude<Kind, 'hashtag'>

export const REDACT_KINDS: { value: RedactKind; label: string; stand: string }[] = [
  { value: 'email', label: 'Emails', stand: 'EMAIL' },
  { value: 'phone', label: 'Phone numbers', stand: 'PHONE' },
  { value: 'card', label: 'Card numbers', stand: 'CARD' },
  { value: 'id', label: 'ID and bank numbers', stand: 'ID' },
  { value: 'link', label: 'Links', stand: 'LINK' },
  { value: 'mention', label: '@ mentions', stand: 'MENTION' },
  { value: 'ip', label: 'IP addresses', stand: 'IP' },
  { value: 'date', label: 'Dates', stand: 'DATE' },
  { value: 'number', label: 'All other numbers', stand: 'NUMBER' },
]

export interface RedactOptions {
  /** names and other words to take out, one to a line */
  words: string
  kinds: RedactKind[]
  /** [EMAIL 1], a black bar of one length for all, or a text of your own */
  style: 'label' | 'bar' | 'own'
  own: string
  /** finds to leave in, by their key */
  keep: string[]
}

export interface Redaction {
  key: string
  kind: string
  text: string
  times: number
  becomes: string
  kept: boolean
}

export interface Redacted {
  text: string
  /** what was found and what became of it, in the order of the text */
  finds: Redaction[]
  replaced: number
  notes: string[]
  /** the file's own name, which can give away what the text no longer does */
  stem: string
}

/** Which file the finds are from. What is left in one must not stay in another. */
export interface RedactSource {
  stem?: string
  id?: string
}

const BAR = '█████'

interface Name {
  text: string
  /** its letters and digits alone, without capitals and accents */
  key: string
  words: string[]
  number: number
  /** as it is written, for C++ and others that are nothing without their signs */
  exact?: string
}

const WORDS = /[\p{L}\p{M}\p{N}]+/gu

function readNames(words: string): Name[] {
  const seen = new Map<string, Name>()
  for (const line of words.split(/\r\n|\n|\r/)) {
    const text = line.trim().replace(/\s+/g, ' ')
    const { text: plain } = foldText(text)
    const parts = plain.match(WORDS) ?? []
    const signs = /[^\p{L}\p{M}\p{N}\s.,'_-]/u.test(plain)
    const key = signs ? plain : parts.join('')
    if (!parts.length || seen.has(key)) continue
    seen.set(key, {
      text,
      key,
      words: parts,
      number: seen.size + 1,
      ...(signs && { exact: plain }),
    })
  }
  return [...seen.values()]
}

/** What may stand between the words of one name: a space, a dash, a few signs at most. */
const BETWEEN = /^\s*(?:[._\-'"+/|&%,;:]\s*){0,3}$/
const MOST_BETWEEN = 80
/** Signs that part the cells or rows of a table, and have to stay where they are. */
const PARTS = /[,;|\t\r\n]/

interface Match {
  name: Name
  /** more than one when a comma, a tab or a line end stands in the name */
  pieces: { start: number; end: number }[]
}

interface Known {
  name: Name
  /** where a space may stand: after how many letters, the usual way and turned round */
  cuts: Set<number>
  turned: boolean
}

/**
 * Every listed name in a text. The text is taken as words, and words in a row
 * are put together and looked up, so Asha Rao is found as ASHA  RAO, asha_rao
 * and AshaRao, over a line end, and as quickly with a thousand names as with one.
 */
class NameFinder {
  private readonly byKey = new Map<string, Known[]>()
  /** names that can stand anywhere: in writing without spaces, or with signs in them */
  private readonly anywhere: Name[]
  private readonly most: number

  constructor(names: Name[]) {
    const add = (key: string, known: Known) => {
      const all = this.byKey.get(key)
      if (all) all.push(known)
      else this.byKey.set(key, [known])
    }
    const cutsOf = (words: string[]) => {
      let length = 0
      return new Set(words.map((word) => (length += word.length)))
    }
    const usual = names.filter(({ exact }) => !exact)
    for (const name of usual) {
      const { words, key } = name
      add(key, { name, cuts: cutsOf(words), turned: false })
      // Rao, Asha is the same person
      if (words.length === 2) {
        add(words[1] + words[0], { name, cuts: cutsOf([words[1], words[0]]), turned: true })
      }
    }
    this.anywhere = names.filter(
      ({ key, exact }) => exact || (isUnspaced(key) && [...key].length > 1),
    )
    // a name can be split at more places than it was listed with: O-Neil for ONeil
    this.most = Math.max(1, ...usual.map(({ words }) => words.length + 1))
  }

  /** Whether words with these gaps between them are this name and not only its letters. */
  private fits({ name, cuts, turned }: Known, gaps: { gap: string; after: string; at: number }[]) {
    const digits = /^\d+$/.test(name.key)
    return gaps.every(({ gap, after, at }) => {
      // "is a" is not Isa: a space has to fall where the name has one
      if (/\s/.test(gap) && !cuts.has(at) && !digits) return false
      // "met Rao. Asha left" are two sentences, but A. Rao is one name
      if (/[.:]\s/.test(gap) && after.length > 1) return false
      return !(turned && /[\r\n]/.test(gap))
    })
  }

  find({ text, at }: Evened): Match[] {
    const out: Match[] = []
    const place = (start: number, end: number) => ({
      start: at(start),
      end: at(end - 1) + (at(end) - at(end - 1)),
    })
    const words = [...text.matchAll(WORDS)]
    for (let i = 0; i < words.length;) {
      let key = ''
      let best: { name: Name; last: number } | undefined
      const gaps: { gap: string; after: string; at: number }[] = []
      for (let j = i; j < words.length && j < i + this.most; j++) {
        const { 0: word, index } = words[j]
        if (j > i) {
          const [before] = words[j - 1]
          const from = words[j - 1].index + before.length
          if (index - from > MOST_BETWEEN) break
          const gap = text.slice(from, index)
          if (!BETWEEN.test(gap)) break
          gaps.push({ gap, after: before, at: key.length })
        }
        key += word
        const found = this.byKey.get(key)?.find((known) => this.fits(known, gaps))
        if (found) best = { name: found.name, last: j }
      }
      if (!best) {
        i++
        continue
      }
      const pieces: Match['pieces'] = []
      let from = words[i].index
      for (let j = i; j <= best.last; j++) {
        const end = words[j].index + words[j][0].length
        if (j < best.last && !PARTS.test(text.slice(end, words[j + 1].index))) continue
        pieces.push(place(from, end))
        if (j < best.last) from = words[j + 1].index
      }
      out.push({ name: best.name, pieces })
      i = best.last + 1
    }
    for (const name of this.anywhere) {
      const { key, exact } = name
      const letter = /[\p{L}\p{N}]/u
      for (let i = text.indexOf(key); i >= 0; i = text.indexOf(key, i + key.length)) {
        const end = i + key.length
        const inside =
          exact &&
          ((letter.test(key[0]) && letter.test(text[i - 1] ?? '')) ||
            (letter.test(key.at(-1)!) && letter.test(text[end] ?? '')))
        if (!inside) out.push({ name, pieces: [place(i, end)] })
      }
    }
    return out
  }
}

/** The same thing written two ways gets one stand-in. */
function keyOf(kind: string, text: string): string {
  const { text: plain } = foldText(text)
  if (['phone', 'card', 'id'].includes(kind)) {
    const bare = plain.replace(/[^\p{L}\p{N}]/gu, '')
    // with or without the code of the country it is the same phone
    return kind === 'phone' ? bare.slice(-10) : bare
  }
  return kind === 'link' ? text : plain.replace(/\s+/g, ' ')
}

export function redactText(
  text: string,
  options: RedactOptions,
  from: RedactSource = {},
): Redacted {
  const names = readNames(options.words)
  const finder = new NameFinder(names)
  const kept = new Set(options.keep)
  const known = new Map<string, Redaction>()
  const numbers = new Map<string, number>()
  const id = from.id ?? ''

  const entryFor = (kind: string, found: string, name?: Name) => {
    const key = `${id}|${kind} ${name ? name.key : keyOf(kind, found)}`
    let entry = known.get(key)
    if (!entry) {
      const label = name ? 'NAME' : REDACT_KINDS.find((each) => each.value === kind)!.stand
      // a name's number is its place in the list, so it is the same in every file
      const number = name?.number ?? (numbers.get(kind) ?? 0) + 1
      if (!name) numbers.set(kind, number)
      const becomes = { label: `[${label} ${number}]`, bar: BAR, own: options.own }[options.style]
      entry = { key, kind: label, text: found, times: 0, becomes, kept: kept.has(key) }
      known.set(key, entry)
    }
    return entry
  }

  /** what goes in one text; the same for the words of a file and for its name */
  const run = (given: string, stand: (entry: Redaction) => string, counted: boolean) => {
    const found: {
      start: number
      end: number
      kind: string
      name?: Name
      order: number
      more?: boolean
    }[] = []
    const add = (finds: Find[]) =>
      finds.forEach(({ start, end, kind }) => found.push({ start, end, kind, order: 0 }))
    if (options.kinds.length) add(detect(given, options.kinds, { redact: true }))
    if (names.length) {
      for (const { name, pieces } of finder.find(foldText(given))) {
        // in the name of a file there are no cells to keep apart
        const all = counted ? pieces : [{ start: pieces[0].start, end: pieces.at(-1)!.end }]
        all.forEach(({ start, end }, i) => {
          found.push({ start, end, kind: 'name', name, order: 1, more: i > 0 })
        })
      }
    }
    // Where two meet, the whole of both goes. An email takes the name in it along.
    found.sort((a, b) => a.start - b.start || b.end - a.end || a.order - b.order)
    let made = ''
    let done = 0
    let replaced = 0
    let shown = 0
    for (const each of found) {
      if (each.end <= done) continue
      const entry = entryFor(each.kind, given.slice(each.start, each.end), each.name)
      if (counted && !each.more) entry.times++
      if (entry.kept) continue
      made += given.slice(done, Math.max(done, each.start))
      // one that starts inside another already has a stand-in right before it
      if (each.start >= shown) {
        made += stand(entry)
        if (!each.more) replaced++
      }
      done = shown = each.end
    }
    return { made: made + given.slice(done), replaced }
  }

  const { made, replaced } = run(text, (entry) => entry.becomes, true)
  const finds = [...known.values()]
  const stem = from.stem
    ? run(
        from.stem,
        ({ becomes }) => (options.style === 'label' ? becomes.slice(1, -1) : 'redacted'),
        false,
      ).made
    : ''
  const left = names.filter(({ key }) => !kept.has(`${id}|name ${key}`))
  return {
    text: made,
    finds,
    replaced,
    stem,
    notes: warnings(text, made, names, left, options.kinds),
  }
}

const some = (list: string[], most = 5) =>
  `${list.slice(0, most).join(', ')}${list.length > most ? '…' : ''}`

/** What is still there and may give somebody away. */
function warnings(
  before: string,
  made: string,
  names: Name[],
  left: Name[],
  kinds: RedactKind[],
): string[] {
  const notes: string[] = []
  const { text, at } = foldText(made)
  const words = new Map<string, { times: number; shown: string }>()
  for (const { 0: word, index } of text.matchAll(WORDS)) {
    const seen = words.get(word)
    if (seen) seen.times++
    else words.set(word, { times: 1, shown: made.slice(at(index), at(index + word.length)) })
  }
  if (left.length) {
    const usual = left.filter(({ exact }) => !exact)
    const byKey = new Set(usual.map(({ key }) => key))
    const sizes = [...new Set(usual.map(({ key }) => key.length))]
    const inside: string[] = []
    for (const [word, { shown }] of words) {
      // stand-ins of our own, such as "name", say nothing
      if (word.length > 2000) continue
      const holds = sizes.some((size) => {
        for (let i = 0; i + size <= word.length; i++) {
          if (byKey.has(word.slice(i, i + size))) return true
        }
        return false
      })
      if (holds) inside.push(shown)
    }
    if (inside.length) {
      notes.push(
        `Still there, inside other words or something you left in: ${some(inside)}. Add them to the list if they should go.`,
      )
    }
    const parts = new Map<string, string>()
    for (const { words: own } of left) {
      if (own.length < 2) continue
      for (const part of own) {
        const seen = [...part].length > 2 && /\p{L}/u.test(part) ? words.get(part) : undefined
        if (seen && !byKey.has(part))
          parts.set(part, `${seen.shown} (${count(seen.times, 'time')})`)
      }
    }
    if (parts.size) {
      notes.push(
        `Part of a name is still there on its own: ${some([...parts.values()])}. Add it to the list if it should go.`,
      )
    }
  }
  if (names.length && before) {
    const there = new Set(new NameFinder(names).find(foldText(before)).map(({ name }) => name))
    // Asha is not missing where every Asha is a part of Asha Rao
    const seen = new Set([...there].flatMap(({ words: own }) => own))
    const missing = names
      .filter((name) => !there.has(name) && !name.words.every((word) => seen.has(word)))
      .map((name) => name.text)
    if (missing.length) notes.push(`On your list, but not in this text: ${some(missing)}.`)
  }
  if (kinds.some((kind) => kind === 'phone' || kind === 'card' || kind === 'id')) {
    const { text: plain } = foldText(made)
    // dates have their own box to tick, and amounts are nobody's secret
    let bare = plain
    for (const { start, end } of findDates(plain).reverse()) {
      bare = `${bare.slice(0, start)}\n${bare.slice(end)}`
    }
    const long = [
      ...new Set(
        [...bare.matchAll(/(?<![\d.,]|[$€£¥₹] ?)\d(?:[ ()/-]?\d){6,}(?![\d]|[.,]\d)/g)]
          .map(([number]) => number)
          .filter((number) => !/^\d{1,3}(?: \d{3})+$|^97[89]/.test(number)),
      ),
    ]
    if (long.length) {
      notes.push(
        `Long numbers that are still there, in case one is private: ${some(long, 4)}. Add it to the list if it should go.`,
      )
    }
  }
  const hidden = findHidden(made).filter(({ code }) => code !== 'U+00A0')
  if (hidden.length) {
    notes.push('There are characters in it that cannot be seen. Clean Up Text takes them out.')
  }
  return notes
}
