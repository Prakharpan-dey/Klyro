import { describe, expect, it } from 'vitest'
import { ASCII, findAscii } from './ascii'
import { modeNotes, readMode, toLetters, toOctal, toSymbolic } from './chmod'
import { explainCron, nextRuns, parseCron, READY_CRONS } from './cron'
import {
  compareVersions,
  explainRange,
  inRange,
  nextVersion,
  readRange,
  readVersion,
  writeVersion,
} from './semver'
import {
  hostsOf,
  joinNetworks,
  kindOf,
  maskOf,
  rangeToNetworks,
  readAddress,
  readNetwork,
  splitNetwork,
  wildcardOf,
  writeAddress,
  writeNetwork,
} from './subnet'
import { dayFacts, fromWall, guessUnit, isoIn, readTime, timeAgo } from './time'

describe('time', () => {
  const read = (text: string, zone = 'UTC') => readTime(text, zone).time

  it('works the unit out from the length', () => {
    expect(
      ['1767225600', '1767225600000', '1767225600000000', '1767225600000000000'].map(guessUnit),
    ).toEqual(['s', 'ms', 'us', 'ns'])
    for (const text of ['1767225600', '1767225600000', '1767225600000000000', '1767225600.0']) {
      expect(read(text)).toBe(Date.UTC(2026, 0, 1))
    }
    expect(read('-1')).toBe(-1000)
    expect(readTime('-1', 'UTC', 'us').time).toBe(-1)
  })

  it('reads dates in a zone, or with their own', () => {
    expect(read('2026-01-01 09:30', 'Asia/Kolkata')).toBe(Date.UTC(2026, 0, 1, 4))
    expect(read('2026-01-01T09:30:00+02:00', 'Asia/Kolkata')).toBe(Date.UTC(2026, 0, 1, 7, 30))
    expect(read('Thu, 01 Jan 2026 00:00:00 GMT', 'Asia/Kolkata')).toBe(Date.UTC(2026, 0, 1))
    expect(read('1 Jan 2026', 'Asia/Kolkata')).toBe(Date.UTC(2025, 11, 31, 18, 30))
  })

  it('refuses days that do not exist and dates that could be two', () => {
    expect(() => read('2026-02-30')).toThrow('no such day')
    expect(() => read('2026-02-30T00:00:00Z')).toThrow('no such day')
    expect(() => read('2026-01-01 25:00')).toThrow('no such time')
    expect(() => read('01/02/2026')).toThrow('day or the month first')
    expect(() => read('soon')).toThrow('not a timestamp')
  })

  it('minds the days clocks change', () => {
    const wall = (month: number, day: number, hour: number) => ({
      year: 2026,
      month,
      day,
      hour,
      minute: 30,
      second: 0,
      ms: 0,
    })
    const skipped = fromWall(wall(3, 8, 2), 'America/New_York')
    expect(isoIn(skipped.time, 'America/New_York')).toBe('2026-03-08T03:30:00-04:00')
    expect(skipped.note).toContain('skip this time')
    const twice = fromWall(wall(11, 1, 1), 'America/New_York')
    expect(isoIn(twice.time, 'America/New_York')).toBe('2026-11-01T01:30:00-04:00')
    expect(twice.note).toContain('comes twice')
  })

  it('knows weeks that belong to another year', () => {
    expect(dayFacts(Date.UTC(2027, 0, 1), 'UTC')).toEqual({
      dayOfYear: 1,
      week: 53,
      weekYear: 2026,
    })
    expect(timeAgo(0, 7_200_000)).toBe('2 hours ago')
    expect(timeAgo(46 * 3_600_000, 0)).toBe('in 2 days')
  })
})

describe('cron', () => {
  const runs = (text: string, zone: string, from: string, count = 3) =>
    nextRuns(parseCron(text), zone, Date.parse(from), count).map((time) => isoIn(time, zone))

  it('finds the next runs', () => {
    expect(runs('30 9 * * 1-5', 'Asia/Kolkata', '2026-01-02T12:00:00Z')).toEqual([
      '2026-01-05T09:30:00+05:30',
      '2026-01-06T09:30:00+05:30',
      '2026-01-07T09:30:00+05:30',
    ])
    expect(runs('0 0 29 2 *', 'UTC', '2026-01-01T00:00:00Z', 2)).toEqual([
      '2028-02-29T00:00:00+00:00',
      '2032-02-29T00:00:00+00:00',
    ])
    expect(runs('0 0 31 2 *', 'UTC', '2026-01-01T00:00:00Z')).toEqual([])
  })

  it('takes either day when both are given', () => {
    expect(runs('0 0 13 * 5', 'UTC', '2026-01-01T12:00:00Z')).toEqual([
      '2026-01-02T00:00:00+00:00',
      '2026-01-09T00:00:00+00:00',
      '2026-01-13T00:00:00+00:00',
    ])
  })

  it('minds the days clocks change, the way cron on Linux does', () => {
    const zone = 'America/New_York'
    expect(runs('*/30 2 * * *', zone, '2026-03-07T12:00:00Z', 1)).toEqual([
      '2026-03-09T02:00:00-04:00',
    ])
    // a set time that is skipped runs right after the change
    expect(runs('30 2 * * *', zone, '2026-03-07T12:00:00Z', 2)).toEqual([
      '2026-03-08T03:00:00-04:00',
      '2026-03-09T02:30:00-04:00',
    ])
    // and one that follows the clock runs in both
    expect(runs('*/30 1 * * *', zone, '2026-11-01T00:00:00Z', 4)).toHaveLength(4)
    expect(runs('*/30 1 * * *', zone, '2026-11-01T00:00:00Z', 4)[3]).toBe(
      '2026-11-01T01:30:00-05:00',
    )
    expect(runs('30 1 * * *', zone, '2026-11-01T00:00:00Z', 2)).toEqual([
      '2026-11-01T01:30:00-04:00',
      '2026-11-02T01:30:00-05:00',
    ])
  })

  it.each([
    ['* * * * *', 'Every minute'],
    [
      '*/15 9-17 * * mon-fri',
      'Every 15 minutes, in the hours from 09:00 to 17:00, from Monday to Friday',
    ],
    ['0 * * * *', 'Every hour, on the hour'],
    ['30 9 * * 1-5', 'At 09:30, from Monday to Friday'],
    ['0 22 * * fri-sun', 'At 22:00, from Friday to Sunday'],
    ['0 0 1,15 * 5', 'At 00:00, on the 1st and 15th of the month and also every Friday'],
    ['0 0 1 1 *', 'At 00:00, on the 1st of the month, in January'],
    ['0 0 */2 * *', 'At 00:00, on every other day from the 1st of the month'],
    ['*/10 * * * * *', 'Every 10 seconds'],
    ['@daily', 'At 00:00, every day'],
  ])('%s is "%s"', (text, words) => expect(explainCron(parseCron(text))).toBe(words))

  it.each([
    ['* * *', 'This has 3'],
    ['60 * * * *', 'from 0 to 59'],
    ['0 0 L * *', 'cron on Linux does not know'],
    ['5-1 * * * *', 'goes backwards'],
    ['@reboot', 'when the computer starts'],
  ])('explains what is wrong with %s', (text, message) =>
    expect(() => parseCron(text)).toThrow(message),
  )

  it('offers only schedules it can read', () => {
    for (const { value } of READY_CRONS) expect(parseCron(value).fields).toHaveLength(5)
  })
})

describe('chmod', () => {
  it('goes between numbers, letters and words for every mode', () => {
    for (let mode = 0; mode <= 0o7777; mode++) {
      expect(readMode(toLetters(mode))).toBe(mode)
      expect(readMode(toOctal(mode))).toBe(mode)
    }
    expect(toLetters(0o4755)).toBe('rwsr-xr-x')
    expect(toLetters(0o1644)).toBe('rw-r--r-T')
    expect(toSymbolic(0o1750)).toBe('u=rwx,g=rx,o=t')
    expect(readMode('drwxr-xr-x 2 me me')).toBe(0o755)
  })

  it('warns about what is unsafe', () => {
    expect(modeNotes(0o777)[0]).toContain('Anyone on the computer can change')
    expect(modeNotes(0o644)).toEqual([])
    expect(() => readMode('789')).toThrow('from 0 to 7')
  })
})

describe('subnets', () => {
  it('works one out', () => {
    const network = readNetwork('192.168.1.20 255.255.255.0')
    expect(writeNetwork(network)).toBe('192.168.1.0/24')
    expect([maskOf(20), wildcardOf(20), kindOf(network)]).toEqual([
      '255.255.240.0',
      '0.0.15.255',
      'Private',
    ])
    expect(hostsOf(network).usable).toBe(254n)
    expect(hostsOf(readNetwork('10.0.0.0/31')).usable).toBe(2n)
    expect(readNetwork('10.0.0.0 0.0.0.255').prefix).toBe(24)
    expect(hostsOf(readNetwork('0.0.0.0/0')).total).toBe(4294967296n)
  })

  it('writes IPv6 the short way', () => {
    const short = (text: string) => writeAddress(readAddress(text).value, 6)
    expect(short('2001:0db8:0000:0000:0001:0000:0000:0001')).toBe('2001:db8::1:0:0:1')
    expect(short('1:0:2:3:4:5:6:7')).toBe('1:0:2:3:4:5:6:7')
    expect(short('0:0:0:0:0:0:0:0')).toBe('::')
    expect(short('::ffff:192.0.2.1')).toBe('::ffff:192.0.2.1')
    expect(kindOf(readNetwork('fe80::1%eth0'))).toBe('Link-local')
  })

  it('splits, covers a range and joins a list', () => {
    const { total, parts } = splitNetwork(readNetwork('10.0.0.0/8'), 24, 3)
    expect(total).toBe(65536n)
    expect(parts.map(writeNetwork)).toEqual(['10.0.0.0/24', '10.0.1.0/24', '10.0.2.0/24'])
    const range = rangeToNetworks(readAddress('10.0.0.5'), readAddress('10.0.0.16'))
    expect(range.map(writeNetwork)).toEqual([
      '10.0.0.5/32',
      '10.0.0.6/31',
      '10.0.0.8/29',
      '10.0.0.16/32',
    ])
    const list = ['10.0.0.128/25', '10.0.0.0/25', '10.0.0.7', '2001:db8::/33', '2001:db8:8000::/33']
    expect(joinNetworks(list.map(readNetwork)).map(writeNetwork)).toEqual([
      '10.0.0.0/24',
      '2001:db8::/32',
    ])
  })

  it.each([
    ['10.0.0', 'is not an address'],
    ['10.0.0.256', 'is not an address'],
    ['010.0.0.1', 'read it as octal'],
    ['10.0.0.0/33', 'has 32 bits'],
    ['10.0.0.0 255.0.255.0', 'is not a mask'],
    ['1::2::3', 'only once'],
    ['1:2:3', 'eight parts'],
  ])('explains what is wrong with %s', (text, message) =>
    expect(() => readNetwork(text)).toThrow(message),
  )
})

describe('versions', () => {
  const v = readVersion

  it('puts them in the order of semver.org', () => {
    const order = [
      '1.0.0-alpha',
      '1.0.0-alpha.1',
      '1.0.0-alpha.beta',
      '1.0.0-beta',
      '1.0.0-beta.2',
      '1.0.0-beta.11',
      '1.0.0-rc.1',
      '1.0.0',
      '1.0.1',
      '1.10.0',
    ]
    expect([...order].reverse().map(v).sort(compareVersions).map(writeVersion)).toEqual(order)
  })

  it.each([
    ['^1.4.0', '1.9.0', true],
    ['^1.4.0', '2.0.0', false],
    ['^0.3.1', '0.4.0', false],
    ['^0.0.3', '0.0.4', false],
    ['~2.1', '2.1.9', true],
    ['~2.1', '2.2.0', false],
    ['1.x || >=2.5.0 <3', '2.6.1', true],
    ['1.2 - 1.4', '1.4.9', true],
    ['^1.0.0', '1.5.0-beta', false],
    ['^1.5.0-alpha', '1.5.0-beta', true],
    ['*', '0.0.1', true],
    ['>= 1.2', '1.2.0', true],
  ])('%s and %s: %s', (range, version, fits) =>
    expect(inRange(v(version), readRange(range))).toBe(fits),
  )

  it('goes to the next one', () => {
    expect(writeVersion(nextVersion(v('1.2.3-rc.1'), 'patch'))).toBe('1.2.3')
    expect(writeVersion(nextVersion(v('1.2.3'), 'minor'))).toBe('1.3.0')
    expect(writeVersion(nextVersion(v('2.0.0-beta'), 'major'))).toBe('2.0.0')
  })

  it('explains ranges and mistakes', () => {
    expect(explainRange(readRange('^1.4.0 || 3.x'))).toBe(
      'from 1.4.0, below 2.0.0, or from 3.0.0, below 4.0.0',
    )
    expect(() => v('1.2')).toThrow('needs three numbers, as in 1.2.0')
    expect(() => v('01.2.3')).toThrow('zero in front')
    expect(() => readRange('^x.y')).toThrow('is not a version')
  })
})

describe('ASCII', () => {
  it('names every character', () => {
    expect(ASCII).toHaveLength(128)
    expect(ASCII.every(({ name }) => name)).toBe(true)
    expect([ASCII[32].name, ASCII[126].name, ASCII[127].char]).toEqual(['Space', 'Tilde', 'DEL'])
  })

  it('is found in every way of writing one', () => {
    for (const query of ['A', '0x41', '01000001']) {
      expect(
        findAscii(query).map(({ code }) => code),
        query,
      ).toEqual([65])
    }
    expect(findAscii('ctrl+c')[0].code).toBe(3)
    expect(findAscii('\\n')[0].code).toBe(10)
    expect(findAscii('escape').map(({ code }) => code)).toContain(27)
    expect(findAscii('é')).toEqual([])
  })
})
