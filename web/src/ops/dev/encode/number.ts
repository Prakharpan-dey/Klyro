/** Whole numbers between bases 2 and 36, of any length, with nothing rounded. */

const DIGITS = '0123456789abcdefghijklmnopqrstuvwxyz'
const PREFIX: Record<string, number> = { '0b': 2, '0o': 8, '0x': 16 }

/** The base a prefix such as 0x gives away. */
export function basePrefix(text: string): number | undefined {
  return PREFIX[/^[+-]?(0[box])/i.exec(text.trim())?.[1].toLowerCase() ?? '']
}

export function readNumber(text: string, base: number): bigint {
  const given = text.trim()
  // a comma is a decimal point in half the world, so it has to stand between thousands
  if (given.includes(',') && !/^[+-]?[1-9]\d{0,2}(,\d{2,3})*,\d{3}$/.test(given)) {
    throw new Error('Whole numbers only. A comma can stand between thousands, as in 1,250,000')
  }
  let body = given.replace(/(?<=\w)[\s_,'](?=\w)/g, '')
  const minus = body.startsWith('-')
  body = body.replace(/^[+-]\s*/, '').toLowerCase()
  if (PREFIX[body.slice(0, 2)] === base) body = body.slice(2)
  if (!body) throw new Error('Type a number first')
  if (/^\w+\.\w*$/.test(body)) throw new Error('Whole numbers only, without a decimal point')
  if (body.length > 10_000) throw new Error('That is over 10,000 digits, more than is shown here')
  const allowed = DIGITS.slice(0, base)
  const wrong = [...body].find((c) => !allowed.includes(c))
  if (wrong !== undefined) {
    throw new Error(
      `"${wrong}" is not a digit in base ${base}, which uses ${base <= 10 ? `0 to ${base - 1}` : base === 11 ? '0 to 9 and A' : `0 to 9 and A to ${allowed.at(-1)!.toUpperCase()}`}`,
    )
  }
  // BigInt reads bases 2, 8, 10 and 16 by itself and quickly
  const lead = { 2: '0b', 8: '0o', 10: '', 16: '0x' }[base]
  let value = 0n
  if (lead !== undefined) value = BigInt(lead + body)
  else for (const c of body) value = value * BigInt(base) + BigInt(DIGITS.indexOf(c))
  return minus ? -value : value
}

export const writeNumber = (value: bigint, base: number) => value.toString(base).toUpperCase()

/** Digits in groups from the right, which is how long numbers are read. */
export function grouped(text: string, size: number): string {
  const [, sign, digits] = /^(-?)(.*)$/.exec(text)!
  return sign + digits.replace(new RegExp(`(?<=.)(?=(?:.{${size}})+$)`, 'g'), ' ')
}

export interface FixedSize {
  bits: number
  /** as the bits are held in memory, a minus as two's complement */
  hex: string
  signed: string
  unsigned: string
}

/** The number in a computer's fixed sizes, for those it fits. */
export function fixedSizes(value: bigint): FixedSize[] {
  return [8, 16, 32, 64].flatMap((bits) => {
    const top = 1n << BigInt(bits)
    if (value >= top || value < -(top / 2n)) return []
    const unsigned = BigInt.asUintN(bits, value)
    return {
      bits,
      hex: unsigned
        .toString(16)
        .toUpperCase()
        .padStart(bits / 4, '0'),
      signed: BigInt.asIntN(bits, value).toString(),
      unsigned: unsigned.toString(),
    }
  })
}
