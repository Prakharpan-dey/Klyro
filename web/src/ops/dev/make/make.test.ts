import { describe, expect, it } from 'vitest'
import { decryptFile, encryptFile } from '../../files/crypt'
import { fromBase64 } from '../encode/base64'
import { pick } from './chance'
import { joinTemplates, TEMPLATES } from './gitignore'
import { hashText, hmacText } from './hash'
import { makeIds, readId } from './ids'
import { KEY_KINDS, makeKeys } from './keys'
import { lockText, unlockText } from './message'
import { makePassword, makePhrase, makePin, passwordBits, phraseBits, strength } from './password'
import { makeSecrets, secretBits, type SecretOptions } from './secret'
import { readTotp, totpCode } from './totp'
import { WORDS } from './wordList'

describe('chance', () => {
  it('favours no number', () => {
    const counts = Array.from({ length: 10 }, () => 0)
    for (let i = 0; i < 20_000; i++) counts[pick(10)]++
    // far outside what luck does: about eleven standard deviations
    for (const count of counts) expect(Math.abs(count - 2000)).toBeLessThan(480)
  })
})

describe('IDs', () => {
  it('makes each kind in its own shape, all different', () => {
    const shapes = {
      v4: /^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/,
      v7: /^[\da-f]{8}-[\da-f]{4}-7[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/,
      ulid: /^[0-7][\dA-HJKMNP-TV-Z]{25}$/,
      nanoid: /^[\w-]{21}$/,
    }
    for (const [kind, shape] of Object.entries(shapes)) {
      const ids = makeIds(kind as keyof typeof shapes, 2000)
      expect(new Set(ids).size).toBe(2000)
      for (const id of ids) expect(id).toMatch(shape)
    }
  })

  it('keeps those with a time in order, and reads the time back', () => {
    for (const kind of ['v7', 'ulid'] as const) {
      const ids = makeIds(kind, 5000, { now: 1_750_000_000_123 })
      expect([...ids].sort()).toEqual(ids)
      expect(readId(ids[4999])?.time?.getTime()).toBe(1_750_000_000_123)
    }
  })

  it('reads the examples of RFC 9562', () => {
    const when = '2022-02-22T19:22:22.000Z'
    expect(readId('C232AB00-9414-11EC-B3C8-9F6BDECED846')?.time?.toISOString()).toBe(when)
    expect(readId('1EC9414C-232A-6B00-B3C8-9F6BDECED846')?.time?.toISOString()).toBe(when)
    expect(readId('{017F22E2-79B0-7CC3-98C4-DC0C0C07398F}')?.time?.toISOString()).toBe(when)
    expect(readId('919108f7-52d1-4320-9bac-f847db4148a8')?.kind).toBe('UUID version 4')
    expect(readId('00000000-0000-0000-0000-000000000000')?.kind).toBe('Nil UUID')
    expect(readId('hello')).toBeUndefined()
  })
})

describe('passwords', () => {
  const options = {
    length: 12,
    capitals: true,
    small: true,
    digits: true,
    signs: true,
    clear: true,
  }

  it('uses every chosen kind and leaves out look-alikes', () => {
    for (let i = 0; i < 500; i++) {
      for (const length of [4, 12]) {
        const made = makePassword({ ...options, length })
        expect(made).toHaveLength(length)
        expect(made).toMatch(/[A-Z]/)
        expect(made).toMatch(/[a-z]/)
        expect(made).toMatch(/\d/)
        expect(made).toMatch(/[^\w]|_/)
        expect(made).not.toMatch(/[Il1O0]/)
      }
    }
  })

  it('says what cannot be made', () => {
    expect(() => makePassword({ ...options, length: 3 })).toThrow('at least 4 places')
    const none = { capitals: false, small: false, digits: false, signs: false }
    expect(() => makePassword({ ...options, ...none })).toThrow('at least one kind')
  })

  it('counts how many there are', () => {
    const digits = { ...options, capitals: false, small: false, signs: false, clear: false }
    expect(passwordBits({ ...digits, length: 6 })).toBeCloseTo(Math.log2(1e6), 9)
    // two places, a digit and a letter: 2 x 10 x 26
    expect(passwordBits({ ...digits, small: true, length: 2 })).toBeCloseTo(Math.log2(520), 9)
  })

  it('makes phrases from the whole list', () => {
    expect(WORDS).toHaveLength(7776)
    expect(new Set(WORDS).size).toBe(7776)
    const phrase = { words: 6, between: ' ', capitals: false, digit: false }
    expect(
      makePhrase(WORDS, phrase)
        .split(' ')
        .every((word) => WORDS.includes(word)),
    ).toBe(true)
    expect(phraseBits(phrase, WORDS.length)).toBeCloseTo(77.55, 2)
    expect(makePhrase(WORDS, { ...phrase, between: '', capitals: true, digit: true })).toMatch(
      /^[A-Z].*\d/,
    )
    expect(makePin(6)).toMatch(/^\d{6}$/)
  })

  it('puts strength in words', () => {
    expect(strength(20)).toEqual({ label: 'Weak', text: 'guessed in under a second' })
    expect(strength(60).label).toBe('Fair')
    expect(strength(128)).toEqual({ label: 'Very strong', text: 'billions of years to guess' })
  })
})

describe('secrets', () => {
  const make = (some: Partial<SecretOptions>) =>
    makeSecrets({ kind: 'hex', size: 16, own: '', prefix: '', count: 1, ...some })

  it('writes them in every form', () => {
    expect(make({})[0]).toMatch(/^[\da-f]{32}$/)
    expect(fromBase64(make({ kind: 'base64' })[0])).toHaveLength(16)
    expect(make({ kind: 'base64url', size: 33 })[0]).toMatch(/^[\w-]{44}$/)
    expect(make({ kind: 'own', own: 'ab', prefix: 'x_' })[0]).toMatch(/^x_[ab]{16}$/)
    expect(() => make({ kind: 'own', own: 'aaa' })).toThrow('at least two')
    expect(new Set(make({ count: 1000 })).size).toBe(1000)
  })

  it('knows how strong they are', () => {
    const own = { kind: 'own', size: 10, own: 'aab c', prefix: '', count: 1 } as const
    expect(secretBits(own)).toBeCloseTo(10 * Math.log2(3), 9)
  })
})

describe('hashes', () => {
  it('gives the known hashes of "abc"', async () => {
    const all = Object.fromEntries((await hashText('abc')).map(({ id, hex }) => [id, hex]))
    expect(all).toMatchObject({
      md5: '900150983cd24fb0d6963f7d28e17f72',
      sha1: 'a9993e364706816aba3e25717850c26c9cd0d89d',
      sha256: 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
      crc32: '352441c2',
    })
  })

  it('signs like RFC 4231, cases 2 and 1', async () => {
    const [, sha256] = await hmacText('what do ya want for nothing?', 'Jefe', 'text')
    expect(sha256.hex).toBe('5bdcc146bf60754e6a042426089575c75a003f089d2739839dec58b964ec3843')
    const [, hex] = await hmacText('Hi There', '0b'.repeat(20), 'hex')
    expect(hex.hex).toBe('b0344c61d8db38535ca8afceaf0bf12b881dc200c9833da726e9376c2e32cff7')
  })
})

describe('sign-in codes', () => {
  // RFC 6238, appendix B
  const seed = {
    'SHA-1': 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ',
    'SHA-256': 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQGEZA====',
    'SHA-512':
      'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQGEZDGNA=',
  }
  it.each([
    [59, 'SHA-1', '94287082'],
    [59, 'SHA-256', '46119246'],
    [59, 'SHA-512', '90693936'],
    [1111111109, 'SHA-1', '07081804'],
    [20000000000, 'SHA-256', '77737706'],
    [20000000000, 'SHA-512', '47863826'],
  ] as const)('at %i with %s is %s', async (at, hash, code) => {
    const settings = { secret: seed[hash], digits: 8, period: 30, hash }
    expect(await totpCode(settings, at * 1000)).toBe(code)
  })

  it('reads the link behind a QR code', () => {
    expect(
      readTotp('otpauth://totp/Shop:me%40x.y?secret=ABC&algorithm=SHA256&digits=8&period=60'),
    ).toEqual({ secret: 'ABC', digits: 8, period: 60, hash: 'SHA-256', label: 'Shop:me@x.y' })
    expect(() => readTotp('otpauth://hotp/x?secret=A')).toThrow('change with time')
    expect(() => readTotp('otpauth://totp/x')).toThrow('no secret')
  })
})

describe('key pairs', () => {
  it('writes every kind in both forms', async () => {
    for (const { value } of KEY_KINDS.filter((kind) => !/3072|4096/.test(kind.value))) {
      const made = await makeKeys(value, 'me@x')
      expect(made.privatePem).toMatch(/^-----BEGIN PRIVATE KEY-----\n/)
      expect(made.publicPem).toMatch(/^-----BEGIN PUBLIC KEY-----\n/)
      expect(made.publicSsh).toMatch(/^(ssh-ed25519|ecdsa-sha2-nistp\d+|ssh-rsa) \S+ me@x\n$/)
      expect(made.fingerprint).toMatch(/^SHA256:[\w+/]{43}$/)
      // the private half carries the public one, so ssh can tell them apart from others
      const inside = new TextDecoder('latin1').decode(
        fromBase64(made.privateSsh.replace(/-----[^-]+-----/g, '')),
      )
      const blob = new TextDecoder('latin1').decode(fromBase64(made.publicSsh.split(' ')[1]))
      expect(inside.startsWith('openssh-key-v1\0')).toBe(true)
      expect(inside).toContain(blob)
    }
  }, 30_000)
})

describe('locked messages', () => {
  it('opens with its password only', async () => {
    const locked = await lockText('Tür 4711 😀\n', 'pw')
    expect(locked).toMatch(/^S0xZUk8x/)
    expect(await unlockText(locked, 'pw')).toBe('Tür 4711 😀\n')
    expect(await unlockText(`  ${locked.replaceAll('\n', ' ')}`, 'pw')).toBe('Tür 4711 😀\n')
    await expect(unlockText(locked, 'other')).rejects.toThrow('Wrong password')
    await expect(unlockText('hello', 'pw')).rejects.toThrow('not a message locked here')
  }, 30_000)

  it('is the same container Decrypt File reads', async () => {
    const locked = await lockText('hi', 'pw')
    const file = await decryptFile(new Blob([fromBase64(locked) as BlobPart]), 'x', 'pw')
    expect([file.name, await file.text()]).toEqual(['message.txt', 'hi'])
    const picture = await encryptFile(new Blob([Uint8Array.of(0xff, 0xfe, 0)]), 'a.png', 'pw')
    const bytes = new Uint8Array(await picture.arrayBuffer())
    const text = btoa(String.fromCharCode(...bytes))
    await expect(unlockText(text, 'pw')).rejects.toThrow('A file is locked in here')
  }, 30_000)
})

describe('.gitignore', () => {
  it('joins templates under their own headings', () => {
    const made = joinTemplates(['Node', 'macOS'], '.env')
    expect(made).toContain('# --- Node.js ---\n')
    expect(made).toContain('node_modules/')
    expect(made.endsWith('# --- This project ---\n.env\n')).toBe(true)
    // the one name with a real carriage return in it
    expect(made).toContain('Icon[\r]')
    expect(joinTemplates([])).toBe('')
    expect(new Set(TEMPLATES.map(({ id }) => id)).size).toBe(TEMPLATES.length)
  })
})
