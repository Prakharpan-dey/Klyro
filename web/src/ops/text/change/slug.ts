import { readLines } from '../lineText'
import { evenOut } from '../find/even'
import { plainLatin } from './clean'

export interface SlugOptions {
  separator: '-' | '_'
  /** letters of other alphabets: kept as they are, or written with Latin ones where they can be */
  other: 'keep' | 'latin'
  /** leave out "the", "and" and the like */
  dropSmall: boolean
  /** cut at a word; nothing for no limit */
  most?: number
}

const SMALL = new Set(
  'a an and are as at be but by for from in is it of on or the to with'.split(' '),
)

/** Cyrillic and Greek by sound, the way passports and road signs write them. */
const SOUNDS: Record<string, string> = Object.fromEntries(
  (
    'а a б b в v г g д d е e ё yo ж zh з z и i й y к k л l м m н n о o п p р r с s т t у u ф f х kh ц ts ч ch ш sh щ shch ъ _ ы y ь _ э e ю yu я ya і i ї yi є ye ґ g ў u ј j љ lj њ nj ћ c џ dz ђ dj ' +
    'α a β v γ g δ d ε e ζ z η i θ th ι i κ k λ l μ m ν n ξ x ο o π p ρ r σ s ς s τ t υ y φ f χ ch ψ ps ω o'
  )
    .split(' ')
    .reduce<string[][]>((pairs, each, i) => {
      if (i % 2) pairs.at(-1)!.push(each === '_' ? '' : each)
      else pairs.push([each])
      return pairs
    }, []),
)

export function slugOf(title: string, options: SlugOptions): string {
  let text = plainLatin(title.normalize('NFKC')).toLowerCase()
  if (options.other === 'latin') {
    text = evenOut(text)
      .text.replace(/[а-яёіїєґўјљњћџђ]/g, (letter) => SOUNDS[letter] ?? letter)
      .normalize('NFD')
      .replace(/(\p{Script=Greek})\p{M}+/gu, '$1')
      .replace(/ου/g, 'ou')
      .replace(/[α-ω]/g, (letter) => SOUNDS[letter] ?? letter)
      // what has no Latin form here cannot stay in a plain address
      .replace(/[^a-z\d\s\p{P}\p{S}]/gu, '')
  }
  let words: string[] =
    text
      .replace(/['’`]/g, '')
      // an emoji goes, and what held its parts together with it
      .replace(
        /[\ufe00-\ufe0f\u20e3]|(?<![\p{L}\p{M}])[\u200c\u200d]|[\u200c\u200d](?!\p{L})/gu,
        '',
      )
      .replace(/&/g, ' and ')
      .replace(/(?<=\p{Nd})%/gu, ' percent ')
      .match(/[\p{L}\p{M}\p{N}\u200c\u200d]+/gu) ?? []
  if (options.dropSmall) {
    const rest = words.filter((word) => !SMALL.has(word))
    // "To be or not to be" should not come out empty
    if (rest.length) words = rest
  }
  const { separator, most } = options
  let slug = ''
  for (const word of words) {
    const next = slug ? `${slug}${separator}${word}` : word
    if (most && [...next].length > most) {
      if (!slug) slug = [...word].slice(0, most).join('')
      break
    }
    slug = next
  }
  return slug
}

export interface Slugs {
  text: string
  made: number
  /** titles with nothing in them that an address can hold */
  empty: number
  repeated: number
}

/** One title to a line; two that would get the same address are numbered. */
export function slugLines(text: string, options: SlugOptions): Slugs {
  const { lines, ending } = readLines(text)
  const taken = new Set<string>()
  const next = new Map<string, number>()
  const out: string[] = []
  let empty = 0
  let repeated = 0
  for (const line of lines) {
    if (!line.trim()) continue
    const slug = slugOf(line, options)
    if (!slug) {
      empty++
      out.push('')
      continue
    }
    let own = slug
    if (taken.has(own)) {
      repeated++
      let n = next.get(slug) ?? 2
      const cut = (tail: string) =>
        options.most
          ? [...slug]
              .slice(0, Math.max(1, options.most - tail.length))
              .join('')
              .replace(/[-_]+$/, '') + tail
          : slug + tail
      while (taken.has((own = cut(`${options.separator}${n}`)))) n++
      next.set(slug, n + 1)
    }
    taken.add(own)
    out.push(own)
  }
  return { text: out.join(ending), made: out.length - empty, empty, repeated }
}
