import { offsetAt, wallOf } from './time'

/** Schedules the way cron on Linux reads them. */

export interface Cron {
  seconds?: Set<number>
  minutes: Set<number>
  hours: Set<number>
  days: Set<number>
  months: Set<number>
  weekdays: Set<number>
  /** a day has to fit only one of the two when both are given */
  eitherDay: boolean
  /** the fields as typed, seconds left out */
  fields: string[]
  secondsField?: string
}

interface Field {
  name: string
  low: number
  high: number
  names?: string[]
}

const MONTHS =
  'January,February,March,April,May,June,July,August,September,October,November,December'.split(',')
const DAYS = 'Sunday,Monday,Tuesday,Wednesday,Thursday,Friday,Saturday'.split(',')
const short = (names: string[]) => names.map((name) => name.slice(0, 3).toLowerCase())

const FIELDS: Field[] = [
  { name: 'minute', low: 0, high: 59 },
  { name: 'hour', low: 0, high: 23 },
  { name: 'day of the month', low: 1, high: 31 },
  { name: 'month', low: 1, high: 12, names: short(MONTHS) },
  { name: 'day of the week', low: 0, high: 7, names: short(DAYS) },
]
const SECOND: Field = { name: 'second', low: 0, high: 59 }

const NAMED: Record<string, string> = {
  '@yearly': '0 0 1 1 *',
  '@annually': '0 0 1 1 *',
  '@monthly': '0 0 1 * *',
  '@weekly': '0 0 * * 0',
  '@daily': '0 0 * * *',
  '@midnight': '0 0 * * *',
  '@hourly': '0 * * * *',
}

function readField(text: string, field: Field): Set<number> {
  const { name, low, high, names } = field
  const fail = (why: string) => new Error(`The ${name}, "${text}", ${why}`)
  if (/[LW#?]/.test(text) && !/^[a-z,-]+$/i.test(text.replace(/[*/\d]/g, ''))) {
    throw fail('uses a sign that only some programs know, such as Quartz. Cron on Linux does not')
  }
  const read = (part: string): number => {
    const named = names?.indexOf(part.toLowerCase()) ?? -1
    if (named >= 0) return named + (name === 'month' ? 1 : 0)
    if (!/^\d+$/.test(part)) {
      if (/^[\dLW]+$/.test(part)) throw fail('uses L or W, which cron on Linux does not know')
      throw fail(part ? `has "${part}" in it, which means nothing here` : 'has a part missing')
    }
    const value = Number(part)
    if (value < low || value > high) throw fail(`has to be from ${low} to ${high}`)
    return value
  }
  const out = new Set<number>()
  for (const part of text.split(',')) {
    const [range, step, ...more] = part.split('/')
    if (more.length) throw fail('has more than one /')
    if (step !== undefined && !/^[1-9]\d*$/.test(step))
      throw fail('needs a number from 1 after the /')
    let from: number
    let to: number
    if (range === '*') [from, to] = [low, high === 7 ? 6 : high]
    else {
      const ends = range.split('-')
      if (ends.length > 2) throw fail('has more than one - in a part')
      from = read(ends[0])
      // 5/15 means from 5 on, every 15
      to = ends.length > 1 ? read(ends[1]) : step ? (high === 7 ? 6 : high) : from
      // Fri-Sun runs up to 7, the other number for Sunday
      if (high === 7 && to === 0 && from > 0) to = 7
      if (to < from) throw fail(`goes backwards: ${ends.join('-')}`)
    }
    for (let i = from; i <= to; i += Number(step ?? 1)) out.add(high === 7 ? i % 7 : i)
  }
  return out
}

export function parseCron(text: string): Cron {
  const given = text.trim()
  if (!given) throw new Error('Type a schedule first, such as 30 9 * * 1-5')
  if (/^@reboot$/i.test(given)) {
    throw new Error('@reboot runs once when the computer starts, so it has no times to list')
  }
  const known = given.startsWith('@') ? NAMED[given.toLowerCase()] : given
  if (!known) throw new Error(`${given} is not a schedule cron knows`)
  const parts = known.split(/\s+/)
  if (parts.length < 5 || parts.length > 6) {
    throw new Error(
      `A schedule has five parts: minute, hour, day, month and weekday. This has ${parts.length}`,
    )
  }
  const secondsField = parts.length === 6 ? parts.shift()! : undefined
  const seconds = secondsField === undefined ? undefined : readField(secondsField, SECOND)
  const [minutes, hours, days, months, weekdays] = parts.map((part, i) =>
    readField(part, FIELDS[i]),
  )
  return {
    seconds,
    secondsField,
    minutes,
    hours,
    days,
    months,
    weekdays,
    // cron looks at the first letter: */2 counts as not given
    eitherDay: !parts[2].startsWith('*') && !parts[4].startsWith('*'),
    fields: parts,
  }
}

function dayFits(cron: Cron, day: number, weekday: number): boolean {
  const [a, b] = [cron.days.has(day), cron.weekdays.has(weekday)]
  return cron.eitherDay ? a || b : a && b
}

/** When the clocks go forward over a time that is not there, the moment they do so. */
function changeBefore(plain: number, offsets: number[], zone: string): number {
  let low = plain - Math.max(...offsets) - 1
  let high = plain - Math.min(...offsets)
  const old = offsetAt(low, zone)
  while (high - low > 1) {
    const middle = Math.floor((low + high) / 2)
    if (offsetAt(middle, zone) === old) low = middle
    else high = middle
  }
  return high
}

/**
 * The next times it runs, by the clock of a zone, minding the days clocks
 * change the way cron on Linux does. A job at a set time runs once even when
 * its hour comes twice, and right after the change when its time is skipped.
 * One whose minute or hour starts with * simply follows the clock.
 */
export function nextRuns(cron: Cron, zone: string, from: number, count: number): number[] {
  const out: number[] = []
  const start = wallOf(from, zone)
  const sorted = (set: Set<number>) => [...set].sort((a, b) => a - b)
  const [hours, minutes] = [sorted(cron.hours), sorted(cron.minutes)]
  const seconds = sorted(cron.seconds ?? new Set([0]))
  const follows = cron.fields[0].startsWith('*') || cron.fields[1].startsWith('*')

  // far enough for ten 29ths of February, also past a year such as 2100 that has none
  const day = new Date(0)
  day.setUTCFullYear(start.year, start.month - 1, start.day)
  for (let i = 0; i < 366 * 49 && out.length < count; i++) {
    const [month, date] = [day.getUTCMonth() + 1, day.getUTCDate()]
    if (cron.months.has(month) && dayFits(cron, date, day.getUTCDay())) {
      const midnight = day.getTime()
      const today = new Set<number>()
      const offsets = [
        ...new Set([
          offsetAt(midnight - 14 * 3600_000, zone),
          offsetAt(midnight + 38 * 3600_000, zone),
        ]),
      ]
      for (const hour of hours) {
        for (const minute of minutes) {
          const plain = midnight + (hour * 60 + minute) * 60_000
          const fits = offsets
            .map((offset) => plain - offset)
            .filter((time) => time + offsetAt(time, zone) === plain)
            .sort((a, b) => a - b)
          if (!fits.length && !follows) fits.push(changeBefore(plain, offsets, zone))
          for (const time of follows ? fits : fits.slice(0, 1)) {
            for (const second of seconds) today.add(time + second * 1000)
          }
        }
        if (offsets.length === 1 && [...today].filter((time) => time > from).length >= count) break
      }
      for (const time of sorted(today)) if (time > from && out.length < count) out.push(time)
    }
    day.setUTCDate(day.getUTCDate() + 1)
  }
  return out
}

const list = (items: string[]) =>
  items.length < 2 ? (items[0] ?? '') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`

const two = (n: number) => String(n).padStart(2, '0')
const ordinal = (n: number) => {
  const end = n % 100 > 10 && n % 100 < 14 ? 'th' : (['th', 'st', 'nd', 'rd'][n % 10] ?? 'th')
  return `${n}${end}`
}

/** "every 15 minutes", when that is truly what the field comes to. */
function evenStep(field: string, size: number): number | undefined {
  const step = Number(/^\*\/(\d+)$/.exec(field)?.[1])
  return step > 1 && size % step === 0 ? step : undefined
}

/** Runs of three or more as "Monday to Friday". */
function ranges(values: Set<number>, name: (n: number) => string): string {
  const sorted = [...values].sort((a, b) => a - b)
  const parts: string[] = []
  for (let i = 0; i < sorted.length;) {
    let j = i
    while (sorted[j + 1] === sorted[j] + 1) j++
    if (j - i >= 2) parts.push(`${name(sorted[i])} to ${name(sorted[j])}`)
    else for (let k = i; k <= j; k++) parts.push(name(sorted[k]))
    i = j + 1
  }
  return list(parts)
}

export function explainCron(cron: Cron): string {
  const { minutes, hours, days, months, weekdays, fields } = cron
  const [minute, hour] = fields
  const allMinutes = minutes.size === 60
  const allHours = hours.size === 24
  const everyMinutes = evenStep(minute, 60)
  const everyHours = evenStep(hour, 24)

  let when: string
  const during = allHours
    ? ''
    : everyHours
      ? `, in every ${ordinal(everyHours)} hour`
      : `, in the ${hours.size === 1 ? 'hour' : 'hours'} from ${ranges(hours, (h) => `${two(h)}:00`)}`
  if (allMinutes) when = `Every minute${during}`
  else if (everyMinutes) when = `Every ${everyMinutes} minutes${during}`
  else if (allHours) {
    const at = ranges(minutes, String)
    when =
      minutes.size === 1 && minutes.has(0)
        ? 'Every hour, on the hour'
        : `Every hour, at ${at} ${minutes.size === 1 && minutes.has(1) ? 'minute' : 'minutes'} past`
  } else if (everyHours) {
    const [only] = minutes
    when =
      minutes.size === 1
        ? `Every ${everyHours} hours${only ? `, at ${only} ${only === 1 ? 'minute' : 'minutes'} past` : ''}`
        : `At ${ranges(minutes, String)} minutes past every ${ordinal(everyHours)} hour`
  } else if (hours.size * minutes.size <= 6) {
    const times = [...hours]
      .sort((a, b) => a - b)
      .flatMap((h) => [...minutes].sort((a, b) => a - b).map((m) => `${two(h)}:${two(m)}`))
    when = `At ${list(times)}`
  } else {
    when = `At ${ranges(minutes, String)} ${minutes.size === 1 && minutes.has(1) ? 'minute' : 'minutes'} past the ${hours.size === 1 ? 'hour' : 'hours'} ${ranges(hours, (h) => `${two(h)}:00`)}`
  }
  if (cron.seconds && !(cron.seconds.size === 1 && cron.seconds.has(0))) {
    const each = evenStep(cron.secondsField!, 60)
    const which =
      cron.seconds.size === 60
        ? 'every second'
        : each
          ? `every ${each} seconds`
          : `at second ${ranges(cron.seconds, String)}`
    const lead = which[0].toUpperCase() + which.slice(1)
    when =
      when === 'Every minute' && !which.startsWith('at')
        ? lead
        : `${lead}: ${when[0].toLowerCase()}${when.slice(1)}`
  }

  // with either day enough, one that takes in every day decides
  const every = cron.eitherDay && (days.size === 31 || weekdays.size === 7)
  const allDays = every || days.size === 31
  const allWeekdays = every || weekdays.size === 7
  // a week reads from Monday, so Friday to Sunday stays together
  const fromMonday = new Set([...weekdays].map((d) => (d + 6) % 7))
  const onWeekdays = ranges(fromMonday, (d) => DAYS[(d + 1) % 7])
  const dayStep = Number(/^\*\/(\d+)$/.exec(fields[2])?.[1])
  const onDays =
    dayStep > 1 && dayStep < 11
      ? `every ${dayStep === 2 ? 'other' : ordinal(dayStep)} day from the 1st`
      : `the ${ranges(days, ordinal)}`
  let which = ''
  if (!allDays && !allWeekdays) {
    which = cron.eitherDay
      ? `, on ${onDays} of the month and also every ${onWeekdays}`
      : `, on ${onDays} of the month, but only if it is ${onWeekdays}`
  } else if (!allDays) which = `, on ${onDays} of the month`
  else if (!allWeekdays)
    which = `, ${/^\w+ to \w+$/.test(onWeekdays) ? 'from' : 'on'} ${onWeekdays}`
  else if (/^At /.test(when) || !allHours) which = ', every day'

  const inMonths = months.size === 12 ? '' : `, in ${ranges(months, (m) => MONTHS[m - 1])}`
  return `${when}${which}${inMonths}`
}

export const READY_CRONS = [
  { value: '* * * * *', label: 'Every minute' },
  { value: '*/5 * * * *', label: 'Every 5 minutes' },
  { value: '*/15 * * * *', label: 'Every 15 minutes' },
  { value: '0 * * * *', label: 'Every hour' },
  { value: '0 */6 * * *', label: 'Every 6 hours' },
  { value: '0 0 * * *', label: 'Every day at midnight' },
  { value: '30 9 * * 1-5', label: 'Weekdays at 9:30' },
  { value: '0 9 * * 1', label: 'Mondays at 9:00' },
  { value: '0 0 1 * *', label: 'The first of the month' },
  { value: '0 0 1 1 *', label: 'Once a year' },
]
