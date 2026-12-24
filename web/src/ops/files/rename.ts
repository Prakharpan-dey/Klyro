export type NameCase = 'same' | 'lower' | 'upper' | 'title'
export type NameOrder = 'given' | 'name' | 'date'

export interface RenameRules {
  /** with {name}, {n}, {date} and {time} in it */
  pattern: string
  find: string
  replace: string
  nameCase: NameCase
  /** the ending in small letters */
  lowerEnding: boolean
  /** of the first file */
  from: number
  /** at least so many digits, filled up with zeros */
  digits: number
  order: NameOrder
}

export interface Renamed<T> {
  file: T
  name: string
  /** what had to be done to the name so that it can be one */
  fixed: boolean
}

interface Named {
  name: string
  lastModified: number
}

const two = (value: number) => String(value).padStart(2, '0')
/** In the time zone of the visitor, as their own folder shows it. */
export function dateParts(ms: number): { date: string; time: string } {
  const when = new Date(ms)
  return {
    date: `${when.getFullYear()}-${two(when.getMonth() + 1)}-${two(when.getDate())}`,
    time: `${two(when.getHours())}.${two(when.getMinutes())}.${two(when.getSeconds())}`,
  }
}

/**
 * The ending of a file: a few letters or digits after the last dot. What stands
 * after the dot in "Mr. Smith" or "version 1.2" is part of the name.
 */
export function splitName(name: string): [name: string, ending: string] {
  const ending = /(?:\.tar)?\.(?:\d{3}|[a-z\d_~-]{0,11}[a-z][a-z\d_~-]{0,11})$/i.exec(name)
  return ending && ending.index > 0 ? [name.slice(0, ending.index), ending[0]] : [name, '']
}

const inCase = (text: string, to: NameCase) =>
  to === 'lower'
    ? text.toLowerCase()
    : to === 'upper'
      ? text.toUpperCase()
      : to === 'title'
        ? // a letter after a sign or a space, but not the s of don't
          text
            .toLowerCase()
            .replace(
              /(^|[\s_\-.([{])(\p{L})/gu,
              (_, before, letter) => before + letter.toUpperCase(),
            )
        : text

/** Names that Windows keeps for itself, with any ending. */
const KEPT = /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])$/i

/** A name every system takes. */
export function safeName(name: string): string {
  const clean = name
    // oxlint-disable-next-line no-control-regex -- no system allows them
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, '-')
    .replace(/[. ]+$/, '')
    .trim()
  if (!clean) return '_'
  return KEPT.test(clean) ? `${clean}_` : clean
}

const byName = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' })

/** Every file with its new name, in the order they are numbered in. */
export function renameAll<T extends Named>(files: T[], rules: RenameRules): Renamed<T>[] {
  const list = [...files]
  if (rules.order === 'name') list.sort((a, b) => byName.compare(a.name, b.name))
  if (rules.order === 'date') list.sort((a, b) => a.lastModified - b.lastModified)
  const taken = new Set<string>()
  return list.map((file, i) => {
    const [own, ending] = splitName(file.name)
    const found = rules.find ? own.split(rules.find).join(rules.replace) : own
    const parts: Record<string, string> = {
      name: found,
      n: String(rules.from + i).padStart(rules.digits, '0'),
      ...dateParts(file.lastModified),
    }
    // in one go, so that a file called {n} keeps its name
    const made = rules.pattern.replace(/\{(name|n|date|time)\}/g, (_, part: string) => parts[part])
    const wanted = inCase(made, rules.nameCase)
    const last = rules.lowerEnding ? ending.toLowerCase() : ending
    let safe = safeName(wanted)
    // systems stop at 255 bytes, and a number may still have to be added
    let room = 240 - new TextEncoder().encode(last).length
    const signs: string[] = []
    for (const sign of safe.slice(0, 1000)) {
      room -= new TextEncoder().encode(sign).length
      if (room < 0) break
      signs.push(sign)
    }
    safe = signs.join('').trimEnd()
    let name = safe + last
    for (let k = 2; taken.has(name.toLowerCase()); k++) name = `${safe} (${k})${last}`
    taken.add(name.toLowerCase())
    return { file, name, fixed: name !== wanted + last }
  })
}
