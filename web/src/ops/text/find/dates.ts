import { evenOut } from './even'

/** Dates as people write them. */

export interface FoundDate {
  start: number
  end: number
  /** the moment it names, as UTC; without a year, in this one */
  time: number
}

const ENGLISH =
  'january february march april may june july august september october november december'.split(' ')
const HINDI: Record<string, number> = {
  जनवरी: 0,
  फरवरी: 1,
  फ़रवरी: 1,
  मार्च: 2,
  अप्रैल: 3,
  मई: 4,
  जून: 5,
  जुलाई: 6,
  अगस्त: 7,
  सितंबर: 8,
  सितम्बर: 8,
  अक्टूबर: 9,
  अक्तूबर: 9,
  नवंबर: 10,
  नवम्बर: 10,
  दिसंबर: 11,
  दिसम्बर: 11,
}

/** German, French and Spanish, January first. */
const OTHERS = [
  'januar jänner februar märz april mai juni juli august september oktober november dezember',
  'janvier février mars avril mai juin juillet août septembre octobre novembre décembre',
  'enero febrero marzo abril mayo junio julio agosto septiembre octubre noviembre diciembre',
]
const FOREIGN: Record<string, number> = Object.fromEntries(
  OTHERS.flatMap((names) => {
    const list = names.split(' ').filter((name) => name !== 'jänner')
    return list.map((name, i) => [name, i])
  }).concat([['jänner', 0]]),
)

const MONTH = `(?:${[...Object.keys(FOREIGN), ...Object.keys(HINDI)].sort((a, b) => b.length - a.length).join('|')}|jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)`
const CLOCK = String.raw`(?:,?[T ]\s?(?<hour>[01]?\d|2[0-3]):(?<minute>[0-5]\d)(?::(?<second>[0-5]\d)(?:\.\d+)?)?(?:\s?(?<half>[ap]\.?m\b\.?))?(?:Z|[+-]\d\d:?\d\d)?)?`
const EDGE = String.raw`(?<![\p{L}\p{M}\p{N}]|\d[./-])`
const STOP = String.raw`(?![\p{L}\p{M}\p{N}]|[./-]\d)`

const FORMS = [
  // 2026-12-23, 2026/12/23
  String.raw`(?<y1>\d{4})(?<s1>[-/.])(?<m1>\d{1,2})\k<s1>(?<d1>\d{1,2})`,
  // 23/12/2026, 23.12.26, 23-12-2026: which is the day is not said
  String.raw`(?<a2>\d{1,2})(?<s2>[-/.])(?<b2>\d{1,2})\k<s2>(?<y2>\d{4}|\d{2})`,
  // 23 December 2026, 23rd Dec, 23-Dec-26
  String.raw`(?<d3>\d{1,2})(?:st|nd|rd|th|er|\.)?(?:\s{1,3}(?:of|de))?[\s-]{1,3}(?<m3>${MONTH})\.?(?:\s{1,3}de(?=\s))?(?:[\s,-]{1,3}(?<y3>\d{4}|'?\d{2}(?![:\d])))?`,
  // December 23, 2026; Dec 23rd
  String.raw`(?<m4>${MONTH})\.?\s{1,3}(?<d4>\d{1,2})(?:st|nd|rd|th)?(?![\d:])(?:,?\s{1,3}(?<y4>\d{4}))?`,
  // December 2026
  String.raw`(?<m5>${MONTH})\.?,?\s{1,3}(?<y5>\d{4})`,
]
const DATE = new RegExp(`${EDGE}(?:${FORMS.join('|')})${CLOCK}${STOP}`, 'giu')

function monthOf(name: string): number {
  const known = HINDI[name] ?? FOREIGN[name.toLowerCase()]
  return known ?? ENGLISH.findIndex((month) => month.startsWith(name.toLowerCase().slice(0, 3)))
}

function yearOf(text: string | undefined): number {
  // without a year people mean this one
  if (!text) return new Date().getFullYear()
  const year = Number(text.replace("'", ''))
  if (text.replace("'", '').length > 2) return year
  return year + (year < 70 ? 2000 : 1900)
}

export function findDates(given: string, dayFirst = true): FoundDate[] {
  const out: FoundDate[] = []
  const { text, at } = evenOut(given)
  for (const found of text.matchAll(DATE)) {
    const g = found.groups as Record<string, string | undefined>
    let year: number
    let month: number
    let day: number
    if (g.y1) [year, month, day] = [Number(g.y1), Number(g.m1) - 1, Number(g.d1)]
    else if (g.y2) {
      const [a, b] = [Number(g.a2), Number(g.b2)]
      // 12/23 can only be one way round, whatever was chosen
      const first = a > 12 ? true : b > 12 ? false : dayFirst
      year = yearOf(g.y2)
      ;[day, month] = first ? [a, b - 1] : [b, a - 1]
    } else if (g.m3) [year, month, day] = [yearOf(g.y3), monthOf(g.m3), Number(g.d3)]
    else if (g.m4) [year, month, day] = [yearOf(g.y4), monthOf(g.m4), Number(g.d4)]
    else [year, month, day] = [Number(g.y5), monthOf(g.m5!), 1]
    let hour = Number(g.hour ?? 0)
    if (g.half && hour <= 12) hour = (hour % 12) + (/^p/i.test(g.half) ? 12 : 0)
    const time = new Date(0)
    time.setUTCFullYear(year, month, day)
    // 31 February would quietly become 3 March
    if (time.getUTCMonth() !== month || time.getUTCDate() !== day) continue
    time.setUTCHours(hour, Number(g.minute ?? 0), Number(g.second ?? 0))
    out.push({
      start: at(found.index),
      end: at(found.index + found[0].length),
      time: time.getTime(),
    })
  }
  return out
}
