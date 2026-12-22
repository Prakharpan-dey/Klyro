/**
 * Dates in a workbook are plain numbers: days since the start of 1900 or 1904,
 * with the time as the fraction. Only the format on the cell says that 45200
 * is a day in October, so without it every date reads as a meaningless number.
 */

export type DateShape = 'date' | 'time' | 'both' | 'length'

/** The formats Excel has built in and leaves out of the file; 14 is the usual date. */
const BUILT_IN: Record<number, DateShape> = {
  14: 'date',
  15: 'date',
  16: 'date',
  17: 'date',
  18: 'time',
  19: 'time',
  20: 'time',
  21: 'time',
  22: 'both',
  45: 'time',
  46: 'length',
  47: 'time',
}

/** What a number format shows, or undefined when it is not about dates. */
export function dateShape(id: number, code: string | undefined): DateShape | undefined {
  if (code === undefined) return BUILT_IN[id]
  const [first] = code
    // quoted words, escaped characters, padding and [colours] are not date parts
    .replace(/"[^"]*"|\\.|_.|\*./g, '')
    .toLowerCase()
    .split(';')
  // [h] counts hours past 24: a length of time, not a time of day
  if (/\[(h+|m+|s+)\]/.test(first)) return 'length'
  const parts = first.replace(/\[[^\]]*\]/g, '').replace(/general/g, '')
  const time = /[hs]/.test(parts)
  // m is a month, except beside hours or seconds, where it is minutes
  const day = /[yd]/.test(parts) || (parts.includes('m') && !time)
  if (day) return time ? 'both' : 'date'
  return time ? 'time' : undefined
}

const DAY = 86_400
/** 31 December 9999, the last day Excel knows. */
const LAST_DAY = 2_958_466

const two = (n: number) => String(n).padStart(2, '0')

function clock(seconds: number): string {
  const rest = seconds % 60
  const minutes = Math.floor(seconds / 60) % 60
  const start = `${two(Math.floor(seconds / 3600))}:${two(minutes)}`
  return rest ? `${start}:${two(rest)}` : start
}

function day(serial: number, from1904: boolean): string {
  if (!from1904) {
    // Excel counts a 29 February 1900 that never was, so earlier days sit one off
    if (serial === 60) return '1900-02-29'
    if (serial < 60) serial++
  }
  const start = from1904 ? Date.UTC(1904, 0, 1) : Date.UTC(1899, 11, 30)
  return new Date(start + serial * DAY * 1000).toISOString().slice(0, 10)
}

/**
 * The date as 2026-12-22, 14:30 or 2026-12-22 14:30, which sorts properly and
 * means the same in every country. Undefined for a number that is no date.
 */
export function formatExcelDate(
  value: number,
  shape: DateShape,
  from1904: boolean,
): string | undefined {
  if (value < 0 || value >= LAST_DAY) return undefined
  // a time is a fraction of a day and never quite exact, so the second is rounded
  const seconds = Math.round(value * DAY)
  if (shape === 'length') return clock(seconds)
  const serial = Math.floor(seconds / DAY)
  const time = clock(seconds % DAY)
  if (shape === 'time') return time
  // day 0 of 1900 is Excel's way of saying there is no day
  if (serial === 0 && !from1904) return shape === 'both' ? time : undefined
  return shape === 'both' ? `${day(serial, from1904)} ${time}` : day(serial, from1904)
}
