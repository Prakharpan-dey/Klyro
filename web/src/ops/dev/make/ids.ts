import { pickFrom, randomBytes } from './chance'

export type IdKind = 'v4' | 'v7' | 'ulid' | 'nanoid'

const CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'
export const NANO = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz_-'

const hex = (bytes: Uint8Array) =>
  Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')

export function formatUuid(bytes: Uint8Array): string {
  return hex(bytes).replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5')
}

const toBig = (bytes: Uint8Array) => BigInt(`0x${hex(bytes) || '0'}`)

function crockford(value: bigint, length: number): string {
  let out = ''
  for (let i = 0; i < length; i++) {
    out = CROCKFORD[Number(value & 31n)] + out
    value >>= 5n
  }
  return out
}

/**
 * Made together, IDs that carry a time also have to sort in the order they were
 * made. Within one batch the random part of each is the one before it plus one
 * and a bit, as both standards suggest.
 */
export function makeIds(
  kind: IdKind,
  count: number,
  options: { size?: number; now?: number } = {},
) {
  const { size = 21, now = Date.now() } = options
  if (kind === 'v4') {
    return Array.from({ length: count }, () => {
      const bytes = randomBytes(16)
      bytes[6] = (bytes[6] & 0x0f) | 0x40
      bytes[8] = (bytes[8] & 0x3f) | 0x80
      return formatUuid(bytes)
    })
  }
  if (kind === 'nanoid') {
    return Array.from({ length: count }, () =>
      Array.from({ length: size }, () => pickFrom(NANO)).join(''),
    )
  }
  const bits = kind === 'v7' ? 74n : 80n
  // the top bit is left empty at the start, so that counting up never runs over
  let random = toBig(randomBytes(10)) & ((1n << (bits - 1n)) - 1n)
  return Array.from({ length: count }, (_, i) => {
    if (i) random += (toBig(randomBytes(4)) || 1n) + 0n
    if (kind === 'ulid') return crockford(BigInt(now), 10) + crockford(random, 16)
    const high = random >> 62n
    const low = random & ((1n << 62n) - 1n)
    const whole = (BigInt(now) << 80n) | (7n << 76n) | (high << 64n) | (2n << 62n) | low
    return whole
      .toString(16)
      .padStart(32, '0')
      .replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5')
  })
}

export interface IdFacts {
  kind: string
  /** when it was made, for the kinds that say */
  time?: Date
  notes: string[]
}

/** From October 1582, when the calendar changed, to 1970, in steps of 100 ns. */
const GREGORIAN = 122192928000000000n

export function readId(text: string): IdFacts | undefined {
  const id = text.trim().replace(/^(urn:uuid:|\{)|\}$/gi, '')
  if (/^[0-7][\dA-HJKMNP-TV-Z]{25}$/i.test(id)) {
    let time = 0
    for (const c of id.slice(0, 10).toUpperCase()) time = time * 32 + CROCKFORD.indexOf(c)
    return { kind: 'ULID', time: new Date(time), notes: ['Sorts in the order it was made.'] }
  }
  const digits = id.replaceAll('-', '').toLowerCase()
  if (!/^[\da-f]{32}$/.test(digits)) return undefined
  if (/^0+$/.test(digits)) return { kind: 'Nil UUID', notes: ['All zeros: it stands for none.'] }
  if (/^f+$/.test(digits)) return { kind: 'Max UUID', notes: ['All ones: the last there can be.'] }
  if (!/[89ab]/.test(digits[16])) {
    return { kind: 'UUID of an old or private kind', notes: ['It does not follow the standard.'] }
  }
  const version = parseInt(digits[12], 16)
  const kind = `UUID version ${version}`
  const from100ns = (steps: bigint) => new Date(Number((steps - GREGORIAN) / 10000n))
  if (version === 1) {
    const steps = BigInt(`0x${digits.slice(13, 16)}${digits.slice(8, 12)}${digits.slice(0, 8)}`)
    // a real network address has this bit off; made-up ones turn it on
    const made = parseInt(digits.slice(20, 22), 16) & 1
    return {
      kind,
      time: from100ns(steps),
      notes: made
        ? ['Its last part is random, not a network address.']
        : [`It holds a network address: ${digits.slice(20).match(/../g)!.join(':')}`],
    }
  }
  if (version === 6) {
    const steps = BigInt(`0x${digits.slice(0, 12)}${digits.slice(13, 16)}`)
    return { kind, time: from100ns(steps), notes: ['Sorts in the order it was made.'] }
  }
  if (version === 7) {
    const time = new Date(parseInt(digits.slice(0, 12), 16))
    return { kind, time, notes: ['Sorts in the order it was made.'] }
  }
  const about: Record<number, string> = {
    2: 'Made from a user or group number.',
    3: 'Made from a name with MD5: the same name always gives this one.',
    4: 'Random, so it says nothing about when or where it was made.',
    5: 'Made from a name with SHA-1: the same name always gives this one.',
    8: 'Laid out in a way of its maker’s own.',
  }
  return version in about
    ? { kind, notes: [about[version]] }
    : { kind: 'UUID of an unknown kind', notes: ['No standard has this version.'] }
}
