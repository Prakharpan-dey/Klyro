/** IPv4 and IPv6 networks, with every address as one whole number. */

export interface Address {
  version: 4 | 6
  value: bigint
}

export interface Network extends Address {
  /** the first address */
  first: bigint
  last: bigint
  prefix: number
}

const sizeOf = (version: 4 | 6) => (version === 4 ? 32 : 128)

export function readAddress(text: string): Address {
  const given = text.trim().replace(/^\[|\]$/g, '')
  if (!given) throw new Error('Type an address first')
  if (!given.includes(':')) return { version: 4, value: readFour(given) }
  const [plain, zone] = given.split('%')
  if (zone !== undefined && !zone) throw new Error('There is nothing after the %')
  let groups = plain
  let tail: bigint | undefined
  // the last part can be written the old way: ::ffff:192.0.2.1
  if (plain.includes('.')) {
    const at = plain.lastIndexOf(':')
    tail = readFour(plain.slice(at + 1))
    groups = `${plain.slice(0, at + 1)}${(tail >> 16n).toString(16)}:${(tail & 0xffffn).toString(16)}`
  }
  const halves = groups.split('::')
  if (halves.length > 2) throw new Error(':: can be used only once in an address')
  const parts = halves.map((half) => (half ? half.split(':') : []))
  for (const part of parts.flat()) {
    if (!/^[\da-f]{1,4}$/i.test(part)) {
      throw new Error(`"${part}" is not a part of an IPv6 address, which has up to 4 hex digits`)
    }
  }
  const missing = 8 - parts.flat().length
  if (halves.length === 1 ? missing !== 0 : missing < 1) {
    throw new Error('An IPv6 address has eight parts, or fewer with one ::')
  }
  const all =
    halves.length === 1 ? parts[0] : [...parts[0], ...Array(missing).fill('0'), ...parts[1]]
  return { version: 6, value: BigInt(`0x${all.map((part) => part.padStart(4, '0')).join('')}`) }
}

function readFour(text: string): bigint {
  const parts = text.split('.')
  if (parts.length !== 4 || parts.some((part) => !/^\d{1,3}$/.test(part) || Number(part) > 255)) {
    throw new Error(`"${text}" is not an address. IPv4 is four numbers up to 255: 192.168.0.1`)
  }
  // some programs read 010 as eight, so it is better not to guess
  const zero = parts.find((part) => /^0\d/.test(part))
  if (zero) throw new Error(`Write ${Number(zero)} and not ${zero}: some programs read it as octal`)
  return parts.reduce((sum, part) => sum * 256n + BigInt(part), 0n)
}

export function writeAddress(value: bigint, version: 4 | 6): string {
  if (version === 4) return [24n, 16n, 8n, 0n].map((by) => (value >> by) & 255n).join('.')
  const parts = longParts(value).map((part) => part.replace(/^0+(?=.)/, ''))
  // the longest run of zeros, the first of equals, and never a single one
  let [best, length] = [-1, 1]
  for (let i = 0; i < 8; i++) {
    let j = i
    while (j < 8 && parts[j] === '0') j++
    if (j - i > length) [best, length] = [i, j - i]
    i = Math.max(i, j)
  }
  const text =
    best < 0
      ? parts.join(':')
      : `${parts.slice(0, best).join(':')}::${parts.slice(best + length).join(':')}`
  // IPv4 inside IPv6 is shown as people know it
  if (value >> 32n === 0xffffn) return `::ffff:${writeAddress(value & 0xffffffffn, 4)}`
  return text
}

const longParts = (value: bigint) => value.toString(16).padStart(32, '0').match(/.{4}/g)!
export const writeLong = (value: bigint) => longParts(value).join(':')

/** The mask as a number of ones, or nothing when they are not all in front. */
function prefixOfMask(value: bigint): number | undefined {
  const bits = value.toString(2).padStart(32, '0')
  return /^1*0*$/.test(bits) ? bits.lastIndexOf('1') + 1 : undefined
}

export function networkOf({ version, value }: Address, prefix: number): Network {
  const free = BigInt(sizeOf(version) - prefix)
  const first = (value >> free) << free
  return { version, value, first, last: first + (1n << free) - 1n, prefix }
}

/** 10.0.0.5/24, 10.0.0.5 255.255.255.0, or an address by itself. */
export function readNetwork(text: string): Network {
  const [front, back, ...more] = text.trim().split(/\s*\/\s*|\s+/)
  if (more.length) throw new Error('Write one network at a time, such as 10.0.0.0/24')
  const address = readAddress(front ?? '')
  const most = sizeOf(address.version)
  if (back === undefined) return networkOf(address, most)
  if (/^\d+$/.test(back)) {
    if (Number(back) > most) {
      throw new Error(`/${back} is too long: an IPv${address.version} address has ${most} bits`)
    }
    return networkOf(address, Number(back))
  }
  if (address.version === 6) throw new Error(`"${back}" has to be a number from 0 to 128`)
  const mask = readFour(back)
  if (mask === 0n && address.value !== 0n) {
    throw new Error(
      '0.0.0.0 as a mask is every address there is, but on a Cisco list it is this one alone. Write /0 or /32',
    )
  }
  const straight = prefixOfMask(mask)
  // Cisco's lists write the mask the other way round
  const prefix = straight ?? prefixOfMask(0xffffffffn - mask)
  if (prefix === undefined) throw new Error(`${back} is not a mask: its ones are not all in front`)
  return networkOf(address, prefix)
}

export const maskOf = (prefix: number) =>
  writeAddress(networkOf({ version: 4, value: 0xffffffffn }, prefix).first, 4)
export const wildcardOf = (prefix: number) => {
  const { first, last } = networkOf({ version: 4, value: 0n }, prefix)
  return writeAddress(last - first, 4)
}

const RANGES: [cidr: string, what: string][] = [
  ['0.0.0.0/8', 'This network'],
  ['10.0.0.0/8', 'Private'],
  ['100.64.0.0/10', 'Shared by an internet provider (CGNAT)'],
  ['127.0.0.0/8', 'This computer (loopback)'],
  ['169.254.0.0/16', 'Link-local, given when there is no DHCP'],
  ['172.16.0.0/12', 'Private'],
  ['192.0.0.0/24', 'Kept for protocols'],
  ['192.0.2.0/24', 'For examples in documents'],
  ['192.88.99.0/24', 'Old IPv6 relay'],
  ['192.168.0.0/16', 'Private'],
  ['198.18.0.0/15', 'For speed tests'],
  ['198.51.100.0/24', 'For examples in documents'],
  ['203.0.113.0/24', 'For examples in documents'],
  ['224.0.0.0/4', 'Multicast'],
  ['255.255.255.255/32', 'Broadcast'],
  ['240.0.0.0/4', 'Kept for the future'],
  ['::/128', 'No address'],
  ['::1/128', 'This computer (loopback)'],
  ['::ffff:0:0/96', 'IPv4 inside IPv6'],
  ['64:ff9b::/96', 'IPv4 through NAT64'],
  ['100::/64', 'Thrown away'],
  ['2001:db8::/32', 'For examples in documents'],
  ['3fff::/20', 'For examples in documents'],
  ['2002::/16', '6to4'],
  ['2001::/32', 'Teredo'],
  ['fc00::/7', 'Private (unique local)'],
  ['fe80::/10', 'Link-local'],
  ['ff00::/8', 'Multicast'],
  ['2000::/3', 'Public'],
]
const known = RANGES.map(([cidr, what]) => ({ ...readNetwork(cidr), what }))

/** What a network is for, or that it is more than one thing. */
export function kindOf({ version, first, last }: Network): string {
  const same = known.filter((r) => r.version === version)
  const whole = same.find((r) => first >= r.first && last <= r.last)
  if (whole && whole.what !== 'Public') return whole.what
  if (same.some((r) => r !== whole && first <= r.last && last >= r.first)) {
    return 'Addresses of several kinds'
  }
  if (whole) return whole.what
  return version === 4 ? 'Public' : 'Not given out'
}

export interface HostFacts {
  total: bigint
  usable: bigint
  from: bigint
  to: bigint
}

/** IPv4 keeps the first and last for itself, except where there is no room. */
export function hostsOf({ version, first, last, prefix }: Network): HostFacts {
  const total = last - first + 1n
  if (version === 6 || prefix >= 31) return { total, usable: total, from: first, to: last }
  return { total, usable: total - 2n, from: first + 1n, to: last - 1n }
}

/** The smaller networks a network divides into. */
export function splitNetwork(network: Network, prefix: number, most: number) {
  const { version, first, prefix: now } = network
  const size = sizeOf(version)
  if (!Number.isInteger(prefix) || prefix < now || prefix > size) {
    throw new Error(`A /${now} divides into networks from /${now} to /${size}`)
  }
  const total = 1n << BigInt(prefix - now)
  const step = 1n << BigInt(size - prefix)
  const count = total > BigInt(most) ? most : Number(total)
  const parts = Array.from({ length: count }, (_, i) =>
    networkOf({ version, value: first + BigInt(i) * step }, prefix),
  )
  return { total, parts }
}

export const writeNetwork = ({ version, first, prefix }: Network) =>
  `${writeAddress(first, version)}/${prefix}`

/** The fewest networks that cover exactly the addresses from one to another. */
export function rangeToNetworks(from: Address, to: Address): Network[] {
  if (from.version !== to.version) throw new Error('One of these is IPv4 and the other IPv6')
  if (from.value > to.value) throw new Error('The first address comes after the last')
  const { version } = from
  const size = sizeOf(version)
  const out: Network[] = []
  let at = from.value
  while (at <= to.value) {
    let free = 0
    // as large as the start allows and the end leaves room for
    while (free < size) {
      const next = 1n << BigInt(free + 1)
      if (at % next || at + next - 1n > to.value) break
      free++
    }
    out.push(networkOf({ version, value: at }, size - free))
    at += 1n << BigInt(free)
  }
  return out
}

/** A list of networks and addresses as the fewest that cover the same ones. */
export function joinNetworks(networks: Network[]): Network[] {
  return ([4, 6] as const).flatMap((version) => {
    const sorted = networks
      .filter((network) => network.version === version)
      .sort((a, b) => (a.first < b.first ? -1 : a.first > b.first ? 1 : 0))
    const runs: { first: bigint; last: bigint }[] = []
    for (const { first, last } of sorted) {
      const run = runs.at(-1)
      if (run && first <= run.last + 1n) run.last = last > run.last ? last : run.last
      else runs.push({ first, last })
    }
    return runs.flatMap(({ first, last }) =>
      rangeToNetworks({ version, value: first }, { version, value: last }),
    )
  })
}
