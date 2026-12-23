export interface NumberOptions {
  /** take numbers and marks away in place of adding them */
  back: boolean
  numbers: boolean
  start: number
  step: number
  /** 001, 002: as many digits as the longest number */
  pad: boolean
  /** what follows the number */
  between: string
  before: string
  after: string
  /** leave empty lines empty, and do not count them */
  skipBlank: boolean
}

/** 1. and 2) and (3) and [4] and 5: and 1.2.3 and a. and iv) with a space or tab after them. */
const MARKED =
  /^(\s*)(?:[([]?\d+(?:\.\d+)*[.):\]-]+| ?\d+(?:\.\d+){2,}|\d+ -|\(?(?:[a-z]|[ivxlc]{1,7})\)|(?:[a-z]|[ivxlc]{1,7})\.)(?:[ \t]|$)/
const BARE = /^(\s*)(-?\d+)(?: -)?(?:[ \t]|$)/

/**
 * "3 apples" may be a number and a line, or three apples. It is taken for a
 * number only when all the lines count on evenly.
 */
function countsOn(lines: string[]): boolean {
  const numbers = lines.filter((line) => line.trim()).map((line) => BARE.exec(line)?.[2])
  if (numbers.length < 2 || numbers.includes(undefined)) return false
  // years in a row are what the lines are about
  if (/^(?:19|20)\d\d$/.test(numbers[0]!)) return false
  const step = Number(numbers[1]) - Number(numbers[0])
  return step !== 0 && numbers.every((n, i) => !i || Number(n) - Number(numbers[i - 1]) === step)
}

export function numberLines(lines: string[], options: NumberOptions): string[] {
  const { back, numbers, before, after, skipBlank } = options
  if (back) {
    const bared = lines.map((line) => {
      let made = line
      if (before && made.startsWith(before)) made = made.slice(before.length)
      if (after && made.endsWith(after)) made = made.slice(0, made.length - after.length)
      return made
    })
    if (!numbers) return bared
    const pattern = countsOn(bared) ? BARE : MARKED
    return bared.map((line) => line.replace(pattern, '$1'))
  }
  const counted = skipBlank ? lines.filter((line) => line.trim()).length : lines.length
  const last = options.start + options.step * Math.max(0, counted - 1)
  const digits = options.pad
    ? Math.max(String(Math.abs(options.start)).length, String(Math.abs(last)).length)
    : 1
  let next = options.start
  return lines.map((line) => {
    if (skipBlank && !line.trim()) return line
    let mark = ''
    if (numbers) {
      mark = `${next < 0 ? '-' : ''}${String(Math.abs(next)).padStart(digits, '0')}${options.between}`
      next += options.step
    }
    return `${before}${mark}${line}${after}`
  })
}
