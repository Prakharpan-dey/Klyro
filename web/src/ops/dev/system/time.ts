/** Unix times and dates, both ways, in any time zone. */

export type TimeUnit = 's' | 'ms' | 'us' | 'ns'

const PER_SECOND: Record<TimeUnit, bigint> = {
  s: 1n,
  ms: 1000n,
  us: 1_000_000n,
  ns: 1_000_000_000n,
}
export const UNIT_NAMES: Record<TimeUnit, string> = {
  s: 'seconds',
  ms: 'milliseconds',
  us: 'microseconds',
  ns: 'nanoseconds',
}

/** The furthest a JavaScript date reaches either way. */
const LAST = 8.64e15

/** By its size: seconds have ten digits from 2001 to 2286, and each finer unit three more. */
export function guessUnit(text: string): TimeUnit {
  const digits = text.replace(/^-|\..*$/g, '').replace(/^0+/, '').length
  return digits <= 11 ? 's' : digits <= 14 ? 'ms' : digits <= 17 ? 'us' : 'ns'
}

export interface Instant {
  /** milliseconds since 1970 */
  time: number
  /** how it was understood */
  read: string
}

/** A number of any unit, or a date written out. */
export function readTime(text: string, zone: string, unit?: TimeUnit): Instant {
  const given = text.trim().replace(/^(\d{1,3})([,_ ]\d{3})+$/, (all) => all.replace(/[,_ ]/g, ''))
  if (!given) throw new Error('Type a timestamp or a date first')
  if (/^-?\d+(\.\d+)?$/.test(given)) {
    const known = unit ?? guessUnit(given)
    const [whole, part = ''] = given.split('.')
    const per = PER_SECOND[known]
    // in whole nanoseconds, so that nothing is rounded on the way
    const scale = 1_000_000_000n / per
    const fraction = BigInt(part.slice(0, 9).padEnd(9, '0')) / per
    const nanos = BigInt(whole) * scale + (given.startsWith('-') ? -fraction : fraction)
    const step = 1_000_000n
    // towards the past, also for times before 1970
    const time = Number((nanos - (((nanos % step) + step) % step)) / step)
    if (!(Math.abs(time) <= LAST)) throw new Error('That is further away than dates go here')
    return { time, read: `Read as ${UNIT_NAMES[known]} since 1970` }
  }
  const read = readDate(given)
  if (!read) {
    if (/^\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}/.test(given)) {
      throw new Error('Is the day or the month first? Write the date as 2026-12-31 to be sure')
    }
    throw new Error('This is not a timestamp or a date. Try 1767225600 or 2026-01-01 09:30')
  }
  checkWall(read.wall)
  if (read.offset !== undefined) {
    return {
      time: utcOf(read.wall) - read.offset * 60_000,
      read: 'Read with the time zone it names',
    }
  }
  const { time, note } = fromWall(read.wall, zone)
  return { time, read: `Read as a time in ${zone}${note ? `. ${note}` : ''}` }
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']
/** The few short names that email has always given one fixed meaning (RFC 5322). */
const ZONE_HOURS: Record<string, number> = {
  z: 0,
  ut: 0,
  utc: 0,
  gmt: 0,
  est: -5,
  edt: -4,
  cst: -6,
  cdt: -5,
  mst: -7,
  mdt: -6,
  pst: -8,
  pdt: -7,
}

/** The ways computers and people write a date whose parts cannot be mistaken for each other. */
function readDate(given: string): { wall: Wall; offset?: number } | undefined {
  // a clock's name in brackets only repeats what the numbers before it say
  const text = given
    .replace(/\s*\([^)]*\)$/, '')
    .replace(/\s+/g, ' ')
    .replace(/ at (?=\d)/i, ' ')
  const clock = /^(\d{1,2}):(\d{2})(?::(\d{2})(?:[.,](\d{1,9}))?)?(?:\s*([ap])\.?m\.?)?\s*(.*)$/i
  const split = (rest: string) => {
    const found = rest ? clock.exec(rest) : null
    if (rest && !found) return undefined
    const [, h = '0', m = '0', s = '0', part = '', half, zone = ''] = found ?? []
    let hour = Number(h)
    if (half) {
      if (hour < 1 || hour > 12) throw new Error('There is no such time of day')
      hour = (hour % 12) + (half.toLowerCase() === 'p' ? 12 : 0)
    }
    const ms = Number(part.padEnd(3, '0').slice(0, 3))
    return { hour, minute: Number(m), second: Number(s), ms, zone }
  }
  const make = (year: string, month: number, day: string, rest: string) => {
    const time = split(rest.trim())
    if (!time) return undefined
    const { zone, ...clockTime } = time
    const wall = { year: Number(year), month, day: Number(day), ...clockTime }
    return zone ? { wall, offset: offsetIn(zone) } : { wall }
  }

  const iso =
    /^(\d{4}|[+-]\d{6})-(\d{1,2})-(\d{1,2})(?:[T ,]+(.*))?$/i.exec(text) ??
    /^(\d{4})\/(\d{1,2})\/(\d{1,2})(?:[T ,]+(.*))?$/i.exec(text)
  if (iso) return make(iso[1], Number(iso[2]), iso[3], iso[4] ?? '')

  // without any marks between, as in calendars and file names
  const packed = /^(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)?(Z?)$/i.exec(text)
  if (packed) {
    const [, y, m, d, hour, minute, second = '00', zone] = packed
    return make(y, Number(m), d, `${hour}:${minute}:${second}${zone}`)
  }

  const named = text.replace(/^(?:mon|tue|wed|thu|fri|sat|sun)[a-z]*\.?,?\s+/i, '')
  const month = (name: string) => MONTHS.indexOf(name.slice(0, 3).toLowerCase()) + 1
  const word =
    '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\\.?'
  const dayFirst = new RegExp(
    `^(\\d{1,2})(?:st|nd|rd|th)?[ /-]${word},?[ /-](\\d{4})(?:[ ,:]+(.*))?$`,
    'i',
  ).exec(named)
  if (dayFirst) return make(dayFirst[3], month(dayFirst[2]), dayFirst[1], dayFirst[4] ?? '')
  const monthFirst = new RegExp(
    `^${word} (\\d{1,2})(?:st|nd|rd|th)?,? (\\d{4})(?:[ ,]+(.*))?$`,
    'i',
  ).exec(named)
  if (monthFirst)
    return make(monthFirst[3], month(monthFirst[1]), monthFirst[2], monthFirst[4] ?? '')

  // C's own way, and what `date` prints: the year comes last, after any zone
  const last = new RegExp(
    `^${word} (\\d{1,2}) (\\d{1,2}:\\d{2}(?::\\d{2})?)(?: ([a-z]+))? (\\d{4})$`,
    'i',
  ).exec(named)
  if (last) return make(last[5], month(last[1]), last[2], `${last[3]} ${last[4] ?? ''}`)
}

/** Minutes ahead of UTC. */
function offsetIn(zone: string): number {
  const found = /^(?:utc|gmt)?\s*([+-])(\d{1,2})(?::?(\d{2}))?$/i.exec(zone)
  if (found) {
    const minutes = Number(found[2]) * 60 + Number(found[3] ?? 0)
    if (minutes > 18 * 60 || Number(found[3] ?? 0) > 59)
      throw new Error(`${zone} is not how far any place is from UTC`)
    return found[1] === '-' ? -minutes : minutes
  }
  const name = zone.toLowerCase()
  // looked up by its own names only, or "constructor" would be one
  const hours = Object.hasOwn(ZONE_HOURS, name) ? ZONE_HOURS[name] : undefined
  if (hours === undefined) {
    throw new Error(
      `"${zone}" is not a time zone with one clear meaning. Write how far from UTC it is, as in +05:30, or choose the zone in the list`,
    )
  }
  return hours * 60
}

export interface Wall {
  year: number
  month: number
  day: number
  hour: number
  minute: number
  second: number
  ms: number
}

function utcOf({ year, month, day, hour, minute, second, ms }: Wall): number {
  const date = new Date(0)
  // the usual way takes the year 50 for 1950
  date.setUTCFullYear(year, month - 1, day)
  date.setUTCHours(hour, minute, second, ms)
  return date.getTime()
}

function checkWall(wall: Wall) {
  const { month, day, hour, minute, second } = wall
  const right = new Date(utcOf({ ...wall, hour: 0, minute: 0, second: 0, ms: 0 }))
  if (month < 1 || month > 12 || right.getUTCMonth() !== month - 1 || right.getUTCDate() !== day) {
    throw new Error('There is no such day in the calendar')
  }
  if (hour > 23 || minute > 59 || second > 59) throw new Error('There is no such time of day')
}

const formats = new Map<string, Intl.DateTimeFormat>()
function formatFor(zone: string) {
  let format = formats.get(zone)
  if (!format) {
    format = new Intl.DateTimeFormat('en-US', {
      timeZone: zone,
      calendar: 'gregory',
      numberingSystem: 'latn',
      hourCycle: 'h23',
      era: 'short',
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      hour: 'numeric',
      minute: 'numeric',
      second: 'numeric',
    })
    formats.set(zone, format)
  }
  return format
}

/** What a clock on the wall there shows at this moment. */
export function wallOf(time: number, zone: string): Wall {
  const parts: Record<string, string> = {}
  for (const { type, value } of formatFor(zone).formatToParts(time)) parts[type] = value
  const year = Number(parts.year)
  return {
    year: parts.era === 'BC' ? 1 - year : year,
    month: Number(parts.month),
    day: Number(parts.day),
    hour: Number(parts.hour),
    minute: Number(parts.minute),
    second: Number(parts.second),
    ms: ((time % 1000) + 1000) % 1000,
  }
}

/** How far ahead of UTC the zone is at this moment, in milliseconds. */
export const offsetAt = (time: number, zone: string) => utcOf(wallOf(time, zone)) - time

const DAY = 86_400_000

/** The moment a clock there shows this, minding the days clocks change. */
export function fromWall(wall: Wall, zone: string): { time: number; note?: string } {
  const plain = utcOf(wall)
  const offsets = [...new Set([offsetAt(plain - DAY, zone), offsetAt(plain + DAY, zone)])]
  const fits = offsets
    .map((offset) => plain - offset)
    .filter((t) => t + offsetAt(t, zone) === plain)
  if (fits.length > 1) {
    return {
      time: Math.min(...fits),
      note: 'The clocks go back then, so this time comes twice; this is the first',
    }
  }
  if (fits.length) return { time: fits[0] }
  return {
    time: plain - Math.min(...offsets),
    note: 'The clocks go forward then and skip this time, so it was moved on by as much',
  }
}

const two = (n: number) => String(n).padStart(2, '0')

export function offsetText(offset: number): string {
  const all = Math.abs(Math.round(offset / 1000))
  const [h, m, s] = [Math.floor(all / 3600), Math.floor(all / 60) % 60, all % 60]
  return `${offset < 0 ? '-' : '+'}${two(h)}:${two(m)}${s ? `:${two(s)}` : ''}`
}

/** Local time with its distance from UTC, as in 2026-01-01T09:30:00+05:30. */
export function isoIn(time: number, zone: string): string {
  const { year, month, day, hour, minute, second, ms } = wallOf(time, zone)
  const long =
    year >= 0 && year <= 9999
      ? String(year).padStart(4, '0')
      : `${year < 0 ? '-' : '+'}${String(Math.abs(year)).padStart(6, '0')}`
  return `${long}-${two(month)}-${two(day)}T${two(hour)}:${two(minute)}:${two(second)}${ms ? `.${String(ms).padStart(3, '0')}` : ''}${offsetText(offsetAt(time, zone))}`
}

export function dayFacts(time: number, zone: string) {
  const { year, month, day } = wallOf(time, zone)
  const midnight = utcOf({ year, month, day, hour: 0, minute: 0, second: 0, ms: 0 })
  const start = (y: number) =>
    utcOf({ year: y, month: 1, day: 1, hour: 0, minute: 0, second: 0, ms: 0 })
  // a week belongs to the year its Thursday is in
  const weekday = (new Date(midnight).getUTCDay() + 6) % 7
  const thursday = midnight + (3 - weekday) * DAY
  const weekYear = new Date(thursday).getUTCFullYear()
  return {
    dayOfYear: Math.round((midnight - start(year)) / DAY) + 1,
    week: Math.floor((thursday - start(weekYear)) / DAY / 7) + 1,
    weekYear,
  }
}

export function timeAgo(time: number, now: number): string {
  const seconds = Math.round((time - now) / 1000)
  const format = new Intl.RelativeTimeFormat('en', { numeric: 'always' })
  const steps: [Intl.RelativeTimeFormatUnit, number][] = [
    ['year', 31_556_952],
    ['month', 2_629_746],
    ['day', 86400],
    ['hour', 3600],
    ['minute', 60],
  ]
  for (const [unit, size] of steps) {
    if (Math.abs(seconds) >= size) return format.format(Math.round(seconds / size), unit)
  }
  return seconds ? format.format(seconds, 'second') : 'now'
}

/** Every zone the browser knows, with UTC, which some leave out. */
export function timeZones(): string[] {
  return [...new Set(['UTC', ...Intl.supportedValuesOf('timeZone')])]
}

export const ownZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
