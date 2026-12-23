import { readAddress } from '../../dev/system/subnet'
import { findDates } from './dates'
import { evenOut } from './even'

/**
 * Finds emails, links, phone numbers and the like.
 *
 * The text may be anything, so no pattern here can take long: each has a fixed
 * longest match, and none starts again inside something it has already refused.
 */

export type Kind =
  'email' | 'link' | 'phone' | 'date' | 'ip' | 'card' | 'id' | 'hashtag' | 'mention' | 'number'

export interface Find {
  kind: Kind
  text: string
  start: number
  end: number
}

const EMAIL =
  /(?<![\p{L}\p{M}\p{N}_%+][.'-]?)([\p{L}\p{M}\p{N}_%+][\p{L}\p{M}\p{N}._%+'-]{0,199}(?:@|%40)(?:[\p{L}\p{M}\p{N}](?:[\p{L}\p{M}\p{N}-]{0,61}[\p{L}\p{M}\p{N}])?\.){1,8}(?:\p{L}[\p{L}\p{M}]{1,62}|xn--[a-z\d-]{1,59}))(?![\p{L}\p{M}\p{N}])/giu
const LINK =
  // oxlint-disable-next-line no-control-regex -- the sign that stands for what was found already
  /(?<![a-z\d_])(?:(?:https?|ftp):\/\/|www\.(?=[\p{L}\p{N}]))[^\s<>"`{}|\\^\u0964\u0001]{1,2048}/giu
const IPV4 = /(?<![\p{L}\p{N}_]|\d\.)\d{1,3}(?:\.\d{1,3}){3}(?!\.?\d|[\p{L}_])/gu
const IPV6 =
  /(?<![\p{L}\p{N}_.:])(?:[\da-f]{0,4}:){2,7}(?:\d{1,3}(?:\.\d{1,3}){3}|[\da-f]{0,4})(?![\p{L}\p{N}_:])/giu
/** In fours, however they are parted, or 15 digits as American Express writes them. */
const CARD_GROUPS =
  /(?<!\d)(?:\d{4}(?:[ .-]{0,3}\d{4}){3}(?:[ .-]\d{1,3})?|3\d{3}[ .-]{0,3}\d{6}[ .-]{0,3}\d{5})(?!\d)/gu
/** The same over the end of a line, when it is four fours and no more. */
const CARD_LINES = /(?<!\d|\d[ .-])\d{4}(?:[\s.-]{1,3}\d{4}){3}(?!\d|[ .-]\d)/gu
const CARD_PIECE = /(?<!\d)\d{13,19}(?!\d)/gu
const IDS = [
  // Aadhaar: 12 digits, nearly always written in fours
  /(?<![\p{L}\d])(?!91[6-9]\d{9})[2-9]\d{3}([\s.-]{0,3})\d{4}[\s.-]{0,3}\d{4}(?![\p{L}\d])/gu,
  // PAN and GSTIN, which holds a PAN
  /(?<![\p{L}\p{N}])(?:\d{2}[A-Z]{5}\d{4}[A-Z][A-Z\d]Z[A-Z\d]|[A-Z]{5}\d{4}[A-Z])(?![\p{L}\p{N}])/giu,
  // Social Security number, and the United Kingdom's National Insurance number
  /(?<![\p{L}\d])(?!000|666|9)\d{3}([ -])(?!00)\d{2}\1(?!0000)\d{4}(?![\p{L}\d])/gu,
  /(?<![\p{L}\p{N}])[A-CEGHJ-PR-TW-Z][A-CEGHJ-NPR-TW-Z] ?\d{2} ?\d{2} ?\d{2} ?[A-D](?![\p{L}\p{N}])/giu,
  // Passport: India, and most others with one or two letters
  /(?<![\p{L}\p{N}])[A-Z]{1,2}[ -]?\d{7}(?![\p{L}\p{N}])/gu,
]
const IBAN =
  /(?<![\p{L}\p{N}])[A-Z]{2}\d{2}(?: ?[A-Z\d]{4}){2,7}(?: ?[A-Z\d]{1,3})?(?![\p{L}\p{N}])/gu
/**
 * Shapes that leave no doubt: ten digits in one piece or in two halves, also over a
 * line end, and the way North America writes them; each with its country if it is there.
 */
const SHAPED =
  /(?<![\p{L}\d_]|\d[.,](?=\d))(?:\+\d{1,3}[ -]?|(?:91|0|1)[ -]?)?(?:[6-9]\d{4}[ -]?\s[ \t]*\d{5}|[6-9]\d{4}-\d{5}|[6-9]\d{9}|\([2-9]\d{2}\) ?\d{3}[ -]\d{4}|[2-9]\d{2}-\d{3}-\d{4})(?![\p{L}\d_]|[.,]\d)/gu
/** Digits with the signs people put between them; what is a phone number in it is worked out below. */
const DIGIT_RUN = /(?<![\p{L}\d_])[+(]{0,2}\d(?:(?:[ ()/-]{0,4}|\.)\d)*(?![\p{L}\d_])/gu
const HASHTAG =
  /(?<![\p{L}\p{M}\p{N}_&/#])[#＃](?=[\p{N}_]*[\p{L}])[\p{L}\p{M}\p{N}_\u200c\u200d]{1,139}/gu
const MENTION =
  /(?<![\p{L}\p{M}\p{N}_.@/])@[\p{L}\p{N}_](?:[\p{L}\p{M}\p{N}_.-]{0,62}[\p{L}\p{M}\p{N}_])?(?![\p{L}\p{N}_@])/gu
const NUMBER =
  /(?<![\p{L}\p{M}\p{N}_]|\p{Nd}\.)(?:(?<![\p{L}\p{M}\p{N}_)\]])[-\u2212])?(?:\d{1,3}(?:\.\d{3})+,\d{1,2}(?!\d)|(?:\p{Nd}{1,3}(?:,\p{Nd}{2,3})+|\p{Nd}{1,400})(?:\.\p{Nd}{1,400})?(?:e[+-]?\d{1,3}(?![\p{L}\p{N}]))?)/gu

/** The mark that closes a sentence or a bracket is not part of the link in it. */
export function trimLink(text: string): string {
  let end = text.length
  while (end) {
    const last = text[end - 1]
    if (/[.,;:!?'’”»*_~。，、；：！？）」』]/.test(last)) end--
    else if (last === ')' || last === ']') {
      const open = last === ')' ? '(' : '['
      const part = text.slice(0, end)
      if (part.split(last).length > part.split(open).length) end--
      else break
    } else break
  }
  return text.slice(0, end)
}

/** The check digit cards have; a wrong one means it is some other number. */
export function luhn(digits: string): boolean {
  let sum = 0
  for (let i = 0; i < digits.length; i++) {
    let value = Number(digits[digits.length - 1 - i])
    if (i % 2) value = value > 4 ? value * 2 - 9 : value * 2
    sum += value
  }
  return digits.length > 0 && sum % 10 === 0
}

const NEXT_CARD = /(?<!\d)\d{4}([ .-]{0,3})(\d{4}(?:\1\d{4}){3})(?!\d)/uy
/** Where a card that adds up starts when `from` is four other digits right before it. */
function laterCard(text: string, from: number): number | undefined {
  NEXT_CARD.lastIndex = from
  const [, gap, card] = NEXT_CARD.exec(text) ?? []
  return card && luhn(digitsOf(card)) ? from + 4 + gap.length : undefined
}

function ibanFits(text: string): boolean {
  const plain = text.replaceAll(' ', '')
  const moved = plain.slice(4) + plain.slice(0, 4)
  let rest = 0
  for (const char of moved) {
    const value = /\d/.test(char) ? char : String(char.charCodeAt(0) - 55)
    for (const digit of value) rest = (rest * 10 + Number(digit)) % 97
  }
  return rest === 1
}

const digitsOf = (text: string) => text.replace(/\D/g, '')
const isYear = (group: string) => /^(?:19|20)\d\d$/.test(group)

/** Ten digits, or eleven to twelve with a 0, 1 or 91 in front. */
const WHOLE = /^(?:[02-9]\d{9}|1800\d{6}|[01]\d{10}|91[6-9]\d{9}|1[3-9]\d{9})$/

/** Numbers people ring, as far as that shows: a plus, brackets or groups, or ten digits. */
function looksLikePhone(text: string): boolean {
  const digits = digitsOf(text)
  const count = digits.length
  if (count < 7 || count > 15) return false
  if (/^\(?\+/.test(text)) return count >= 8
  if (/^\d+$/.test(text)) return WHOLE.test(digits)
  const opens = text.split('(').length
  if (opens !== text.split(')').length || opens > 2) return false
  // a number with a decimal point, two of them on a map, or 1 250 000 and 1.250.000
  if (/^\d+\.\d+$/.test(text) || /^\d{1,3}\.\d{3,} +\d{1,3}\.\d{3,}$/.test(text)) return false
  if (count < 10 && /^\d{1,3}(?:([ .])\d{3})(?:\1\d{3})*$/.test(text)) return false
  if (/^\d{1,3}(?:\.\d{3})+$/.test(text)) return false
  const groups = text.split(/\D+/).filter(Boolean)
  // 100 200 300, 0800-1700 and 1500-2000, amounts side by side, and the number of a book
  if (groups.length > 2 && groups.every((group) => group.length === 3) && !/^0/.test(digits))
    return false
  if (groups.length === 2 && groups.every((group) => /^[012]\d\d0$/.test(group))) return false
  if (groups.length > 1 && groups.every((group) => group.endsWith('00'))) return false
  if (count === 13 && /^97[89]/.test(digits)) return false
  if (/^\d{1,2}([/.-])\d{1,2}\1(?:\d{4}|\d{2})$/.test(text)) return false
  // a span of years, 2026-000123, 2026 12 23, or a row of scores
  if (groups.every(isYear) || (groups.length === 2 && isYear(groups[0]) && /-/.test(text)))
    return false
  if (groups.length === 3 && isYear(groups[0]) && groups[1].length < 3 && groups[2].length < 3)
    return false
  if (count < 10 && groups.every((group) => group.length < 3)) return false
  return groups.length <= 6 && groups.filter((group) => group.length < 2).length <= 1
}

/** Without the brackets that have no other half here: "(98765 43210 after 6)". */
function balanced(run: string): string {
  const signs = [...run]
  const open: number[] = []
  signs.forEach((sign, i) => {
    if (sign === '(') open.push(i)
    else if (sign === ')' && open.pop() === undefined) signs[i] = ' '
  })
  for (const i of open) signs[i] = ' '
  return signs.join('')
}

/** The phone numbers in a run of digits, which may hold several, or one and something else. */
function phonesIn(run: string): [start: number, text: string][] {
  // places on a map
  if (/^\d{1,3}\.\d{3,}(?: +\d{1,3}\.\d{3,})*$/.test(run)) return []
  // the number of a book
  if (/^97[89]/.test(run) && digitsOf(run).length === 13) return []
  if (looksLikePhone(run)) {
    // two that stand apart by a slash are two, but 030/901820 is one
    const halves = run.split('/')
    if (halves.length < 2 || !halves.every((half) => looksLikePhone(half.trim()))) {
      const alone = run.split(/\D+/).some((group) => WHOLE.test(group))
      // ten digits in one piece are a whole number, and what follows is something else
      if (!alone || /^\(?\+/.test(run)) return [[0, run]]
    }
  }
  const out: [number, string][] = []
  const groups = [...run.matchAll(/[+(]{0,2}\d+\)?/g)]
  for (let i = 0; i < groups.length;) {
    const from = groups[i].index
    let best = 0
    // the shortest stretch that is a whole number, or else the longest that could be one
    for (let j = i; j < groups.length && j < i + 6; j++) {
      const text = run.slice(from, groups[j].index + groups[j][0].length)
      if (digitsOf(text).length > 15 || (j > i && /^[+]/.test(groups[j][0]))) break
      if (!looksLikePhone(text)) continue
      best = j + 1
      const digits = digitsOf(text).length
      if (digits >= (text.startsWith('+') ? 11 : 10)) break
    }
    if (best) {
      const last = groups[best - 1]
      out.push([from, run.slice(from, last.index + last[0].length)])
      i = best
    } else i++
  }
  return out
}

/** In order: what an earlier one took is not looked at again by the later ones. */
const ORDER: Kind[] = [
  'link',
  'email',
  'ip',
  'date',
  'card',
  'id',
  'phone',
  'hashtag',
  'mention',
  'number',
]

/** `text` is evened out, with what was found before made blank. */
function* candidates(kind: Kind, text: string, dayFirst: boolean): Generator<[number, string]> {
  const all = (pattern: RegExp) => text.matchAll(pattern)
  if (kind === 'link') {
    for (const { 0: found, index } of all(LINK)) {
      const link = trimLink(found)
      if (/[\p{L}\p{N}]/u.test(link.replace(/^(?:\w+:\/\/|www\.)/i, ''))) yield [index, link]
    }
  } else if (kind === 'email') {
    for (const { 0: found, index } of all(EMAIL)) yield [index, found]
  } else if (kind === 'ip') {
    for (const pattern of [IPV4, IPV6]) {
      for (const { 0: found, index } of all(pattern)) {
        // 12:30:45 has the look of one, and a::b is C++ far more often
        if (found.includes(':') && !(/::|(?:[\da-f]+:){7}/i.test(found) && /\d/.test(found)))
          continue
        try {
          readAddress(found)
          yield [index, found]
        } catch {
          // 999.1.1.1 is a version or a section number
        }
      }
    }
  } else if (kind === 'date') {
    for (const { start, end } of findDates(text, dayFirst)) yield [start, text.slice(start, end)]
  } else if (kind === 'card') {
    CARD_GROUPS.lastIndex = 0
    for (let match = CARD_GROUPS.exec(text); match; match = CARD_GROUPS.exec(text)) {
      const { 0: found, index } = match
      const digits = digitsOf(found)
      const groups = found.split(/\D+/)
      // the last four of a number before it may look like the first four of the card
      const later = luhn(digits) ? undefined : laterCard(text, index)
      if (later !== undefined) {
        CARD_GROUPS.lastIndex = later
        continue
      }
      // in fours it is a card to anybody reading it, whether its last digit is right or not
      if (
        groups.length > 1 &&
        digits.length <= 19 &&
        !groups.every(isYear) &&
        !groups.every((group) => group.endsWith('00'))
      ) {
        const sixteen = /^\d{4}(?:\D*\d{4}){3}/.exec(found)?.[0]
        const card = sixteen && !luhn(digits) ? sixteen : found
        CARD_GROUPS.lastIndex = index + card.length
        yield [index, card]
      }
    }
    for (const { 0: found, index } of all(CARD_LINES)) {
      if (/\s\s|[\r\n]/.test(found) && !found.split(/\D+/).every(isYear)) yield [index, found]
    }
    for (const { 0: found, index } of all(CARD_PIECE)) if (luhn(found)) yield [index, found]
  } else if (kind === 'id') {
    for (const { 0: found, index } of all(IBAN)) {
      // the last word may only stand next to it
      let iban = found
      while (iban.length > 14 && !ibanFits(iban)) iban = iban.replace(/ ?[A-Z\d]{1,4}$/, '')
      if (iban.length > 14) yield [index, iban]
    }
    for (const pattern of IDS) {
      for (const { 0: found, index } of all(pattern)) {
        const groups = found.split(/\D+/)
        if (!groups.every(isYear) && !groups.every((group) => group.endsWith('00'))) {
          yield [index, found]
        }
      }
    }
  } else if (kind === 'phone') {
    // the ones in a known shape first, or a number beside them would be taken for a part
    const plain: { start: number; end: number }[] = []
    for (const { 0: found, index } of all(SHAPED)) {
      if (/[$€£¥₹] ?$/.test(text.slice(Math.max(0, index - 2), index))) continue
      plain.push({ start: index, end: index + found.length })
      yield [index, found]
    }
    for (const { 0: whole, index } of blankOut(text, plain).matchAll(DIGIT_RUN)) {
      const run = balanced(whole)
      let from = 0
      // an amount with its currency; what follows it can still be a number to ring
      if (/[$€£¥₹] ?$/.test(text.slice(Math.max(0, index - 2), index))) {
        from = /^\D*\d+\D*/.exec(whole)![0].length
      }
      const found = run.slice(from)
      if (/\d[.,]$/.test(text.slice(Math.max(0, index - 2), index)) && found.length < 10) continue
      for (const [start, phone] of phonesIn(found)) {
        // the brackets around the whole of it stay
        const lead = /^\(\d+\)$/.test(phone) ? 1 : /^ */.exec(phone)![0].length
        const bare = phone.slice(lead, lead && phone.endsWith(')') ? -1 : undefined)
        yield [index + from + start + lead, bare.trimEnd()]
      }
    }
  } else {
    const pattern = { hashtag: HASHTAG, mention: MENTION, number: NUMBER }[kind]
    for (const { 0: found, index } of all(pattern)) yield [index, found]
  }
}

/** Written without spaces, so a number or an address can stand right next to their letters. */
const TIGHT =
  /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}]/gu
/** The same after a link, but not where they are a part of its path. */
const TIGHT_AFTER = new RegExp(`(?<![/=#]|${TIGHT.source})(?:${TIGHT.source})+`, 'gu')
/** 1200.50 is money and no part of a phone number; 01.23.45.67.89 may be one. */
const AMOUNT = /(?<![\d.])\d+\.\d{1,2}(?![\d.])/g
const blank = (text: string) => '\u0001'.repeat(text.length)

/** The text with these stretches made blank; they come in order and apart. */
function blankOut(text: string, ranges: { start: number; end: number }[]): string {
  const parts: string[] = []
  let done = 0
  for (const { start, end } of ranges) {
    parts.push(text.slice(done, start), blank(text.slice(start, end)))
    done = end
  }
  return parts.join('') + text.slice(done)
}

interface DetectOptions {
  dayFirst?: boolean
  /** for taking things out: a link that stays does not hide the email in it */
  redact?: boolean
}

/**
 * Everything of the wanted kinds, in the order of the text. Kinds that were not
 * asked for are looked for as well, so that a date is not read as a phone number.
 */
export function detect(
  given: string,
  wanted: Kind[],
  { dayFirst = true, redact = false }: DetectOptions = {},
): Find[] {
  const even = evenOut(given)
  let text = even.text
  const out: Find[] = []
  const last = Math.max(...wanted.map((each) => ORDER.indexOf(each)))
  for (const kind of ORDER.slice(0, last + 1)) {
    const asked = wanted.includes(kind)
    // what may be left in the text must not keep something else from being taken out
    if (redact && !asked && (kind !== 'date' || wanted.includes('number'))) continue
    const found: { start: number; end: number }[] = []
    const search = (where: string) => {
      for (const [start, each] of candidates(kind, where, dayFirst)) {
        found.push({ start, end: start + each.length })
      }
    }
    if (kind === 'email') {
      search(text.replace(TIGHT, blank))
      // an address can be in those letters too, where nothing was found without them
      const rest = blankOut(text, found)
      if (/@/.test(rest)) search(rest)
    } else if (kind === 'card' || kind === 'id') {
      // the end of a phone number and the start of what follows it are no card
      search(text.replace(TIGHT, blank).replace(SHAPED, blank))
    } else if (kind === 'phone') search(text.replace(TIGHT, blank).replace(AMOUNT, blank))
    else if (kind === 'link') search(text.replace(TIGHT_AFTER, blank))
    else search(text)
    found.sort((a, b) => a.start - b.start || b.end - a.end)
    let done = 0
    const apart = found.filter(({ start, end }) => {
      const free = start >= done
      if (free) done = end
      return free
    })
    text = blankOut(text, apart)
    if (!asked) continue
    for (const { start, end } of apart) {
      const from = even.at(start)
      const to = even.at(end - 1) + (even.at(end) - even.at(end - 1))
      out.push({ kind, text: given.slice(from, to), start: from, end: to })
    }
  }
  return out.sort((a, b) => a.start - b.start)
}
