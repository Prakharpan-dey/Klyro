import { describe, expect, it } from 'vitest'
import { CURL_TARGETS, parseCurl, splitCommand, writeRequest } from './curl'
import { decodeJwt, JWT_ALGORITHMS, setTimes, signJwt, verifyJwt } from './jwt'
import { findMime, MIME_TYPES } from './mimeTypes'
import { findStatus, STATUS_CODES } from './statusCodes'
import { buildUrl, campaignUrls, parseUrl, queryParts, stripTrackers } from './url'
import { readAgent } from './userAgent'
import { makeKeys } from '../make/keys'

describe('JWT', () => {
  // RFC 7515, appendix A.1
  const token =
    'eyJ0eXAiOiJKV1QiLA0KICJhbGciOiJIUzI1NiJ9.eyJpc3MiOiJqb2UiLA0KICJleHAiOjEzMDA4MTkzODAsDQogImh0dHA6Ly9leGFtcGxlLmNvbS9pc19yb290Ijp0cnVlfQ.dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk'
  const secret =
    'AyM1SysPpbyDfgZld3umj1qzKObwVMkoqQ-EstJQLr_T-1qS0gZH75aKtMN3Yj0iPS4hcgUuTwjAzZr1Z9CAow'

  it('checks the token of the standard', async () => {
    expect(await verifyJwt(token, { text: secret, base64: true })).toBe(true)
    expect(await verifyJwt(`Bearer ${token}`, { text: secret, base64: true })).toBe(true)
    expect(await verifyJwt(token, { text: 'wrong', base64: false })).toBe(false)
    const jwk = JSON.stringify({ kty: 'oct', k: secret })
    expect(await verifyJwt(token, { text: jwk, base64: false })).toBe(true)
  })

  it('reads it without calling it valid', () => {
    const { claims, dates, algorithm } = decodeJwt(token)
    expect(algorithm).toBe('HS256')
    expect(claims[1]).toMatchObject({ name: 'exp', value: '1300819380' })
    expect(claims[1].meaning).toBe('Not valid after 2011-03-22 18:43:00 UTC')
    expect(dates.state).toBe('expired')
    expect(decodeJwt(token, 1_300_000_000_000).dates.state).toBe('open')
  })

  it('warns about "none" and never checks it', async () => {
    const none = `${btoa('{"alg":"none"}')}.${btoa('{}')}.`.replaceAll('=', '')
    expect(decodeJwt(none).warnings[0]).toContain('Never trust one')
    await expect(verifyJwt(none, { text: 'x', base64: false })).rejects.toThrow('no signature')
  })

  it('signs and checks with every kind, and notices a change', async () => {
    const kinds = ['rsa2048', 'p256', 'p384', 'p521', 'ed25519'] as const
    const [rsa, p256, p384, p521, ed] = await Promise.all(kinds.map((kind) => makeKeys(kind, '')))
    const own: Record<string, typeof rsa> = { ES256: p256, ES384: p384, ES512: p521, EdDSA: ed }
    for (const algorithm of JWT_ALGORITHMS) {
      const pair = algorithm.startsWith('HS') ? undefined : (own[algorithm] ?? rsa)
      const sign = { text: pair?.privatePem ?? 'secret', base64: false }
      const check = { text: pair?.publicPem ?? 'secret', base64: false }
      const made = await signJwt(
        `{"alg":"${algorithm}"}`,
        '{"n":12345678901234567890}',
        algorithm,
        sign,
      )
      expect(await verifyJwt(made, check), algorithm).toBe(true)
      const [head, , signature] = made.split('.')
      const other = `${head}.${btoa('{"n":1}').replaceAll('=', '')}.${signature}`
      expect(await verifyJwt(other, check), algorithm).toBe(false)
      expect(decodeJwt(made).claims[0].value).toBe('12345678901234567890')
    }
    // a public key used as a shared secret is a well-known attack
    const forged = await signJwt('{"alg":"HS256"}', '{}', 'HS256', { text: 'k', base64: false })
    await expect(verifyJwt(forged, { text: rsa.publicPem, base64: false })).rejects.toThrow(
      'attack',
    )
  }, 30_000)

  it('explains what is not a token', () => {
    expect(() => decodeJwt('abc')).toThrow('has only one')
    expect(() => decodeJwt('a.b.c.d.e')).toThrow('encrypted')
    expect(() => decodeJwt('a.b.c')).toThrow('header')
  })

  it('sets times and leaves the rest as typed', () => {
    expect(JSON.parse(setTimes('{"exp":1,"a":1.50}', 100, 60))).toEqual({
      a: 1.5,
      iat: 100,
      exp: 160,
    })
    expect(setTimes('{"a":1.50}', 100, 60)).toContain('1.50')
  })
})

describe('addresses', () => {
  it('takes one apart', () => {
    expect(parseUrl('https://me:p%40ss@x.org:81/a%20b?q=1&q=%C3%A9+b#t%20u')).toEqual({
      scheme: 'https',
      user: 'me',
      password: 'p@ss',
      host: 'x.org',
      port: '81',
      path: '/a%20b',
      hash: 't u',
      params: [
        ['q', '1'],
        ['q', 'é b'],
      ],
    })
    expect(parseUrl('localhost:3000/a')).toMatchObject({ host: 'localhost', port: '3000' })
    expect(() => parseUrl('http://')).toThrow('not a whole address')
  })

  it('changes one part of the query and leaves the rest letter for letter', () => {
    const url = 'x.org/a?name=Jos%E9&&x=a+b&e=&l[]=1&f#t'
    const parts = queryParts(url)
    expect(buildUrl(url, parts)).toBe(url)
    expect(parts[2]).toMatchObject({ raw: 'x=a+b', name: 'x', value: 'a b' })
    const changed = parts.map((part) => (part.name === 'x' ? { name: 'x y', value: 'c&d' } : part))
    expect(buildUrl(url, [...changed, { name: '', value: '' }])).toBe(
      'x.org/a?name=Jos%E9&&x%20y=c%26d&e=&l[]=1&f#t',
    )
    expect(buildUrl('x.org?a=1', [])).toBe('x.org')
  })

  it('does not take words for a site', () => {
    expect(() => parseUrl('hello world')).toThrow('not a whole address')
  })

  it('takes trackers out and leaves the rest letter for letter', () => {
    expect(stripTrackers('https://x.y/?id=a+b%2Fc&utm_source=n&fbclid=1&ref=2#h')).toEqual({
      url: 'https://x.y/?id=a+b%2Fc&ref=2#h',
      removed: ['utm_source', 'fbclid'],
    })
    expect(stripTrackers('https://x.y/?gclid=1').url).toBe('https://x.y/')
  })

  it('tags a list of links', () => {
    const campaign = {
      source: 'News Letter',
      medium: 'Email',
      campaign: 'é',
      id: '',
      term: '',
      content: '',
    }
    const made = campaignUrls(
      'https://a.b/?x=1&utm_source=old#z\nnot an address\na.b\nmailto:a@b.c\nhttps://a.b/x y',
      campaign,
      true,
    )
    expect(made[0].url).toBe(
      'https://a.b/?x=1&utm_source=news_letter&utm_medium=email&utm_campaign=%C3%A9#z',
    )
    expect(made[1].problem).toBeTruthy()
    expect(made[2].url).toContain('https://a.b?utm_source=')
    expect(made[3].problem).toBeTruthy()
    expect(made[4].url).toContain('https://a.b/x%20y?utm')
  })
})

describe('cURL', () => {
  it('splits a command the way a shell does', () => {
    expect(splitCommand(`curl 'a b' "c\\"d" e\\ f $'g\\n\\u00e9' h'i'"j" \\\n -k`)).toEqual([
      'curl',
      'a b',
      'c"d',
      'e f',
      'g\né',
      'hij',
      '-k',
    ])
  })

  it('reads the options people use', () => {
    const made = parseCurl(
      `$ curl -sSLXPUT 'https://x.y/a' -H 'A: b' -H 'Empty;' -u me:pw -b 'c=1' -d a=1 --data-urlencode 'b=1 2' -m 5 -k`,
    )
    expect(made).toMatchObject({
      method: 'PUT',
      url: 'https://x.y/a',
      user: 'me:pw',
      follow: true,
      insecure: true,
      timeout: 5,
      body: { kind: 'text', text: 'a=1&b=1%202' },
      notes: [],
    })
    expect(made.headers).toEqual([
      ['A', 'b'],
      ['Empty', ''],
      ['Cookie', 'c=1'],
      ['Content-Type', 'application/x-www-form-urlencoded'],
    ])
    expect(parseCurl('curl -G x.y -d a=1').url).toBe('http://x.y?a=1')
    expect(parseCurl('curl -I x.y').method).toBe('HEAD')
  })

  it('names what it leaves out', () => {
    expect(parseCurl('curl x.y --proxy z:1 --cert c').notes[0]).toContain('--proxy, --cert')
  })

  it('writes the same request in every language', () => {
    const request = parseCurl(
      `curl x.y -H "Content-Type: application/json" -d '{"a":"it\\u0027s"}'`,
    )
    const all = Object.fromEntries(
      CURL_TARGETS.map(({ value }) => [value, writeRequest(request, value).text]),
    )
    expect(all.fetch).toContain('body: ')
    expect(all.axios).toContain("method: 'post'")
    expect(all.python).toContain('requests.post(')
    expect(all.httpie).toContain('POST http://x.y')
  })

  it('keeps long numbers by leaving the body as text', () => {
    const request = parseCurl(`curl x.y --json '{"id":12345678901234567890}'`)
    expect(writeRequest(request, 'fetch').text).toContain(`body: '{"id":12345678901234567890}'`)
  })

  it('explains what it cannot read', () => {
    expect(() => parseCurl('wget x')).toThrow('does not start with curl')
    expect(() => parseCurl("curl 'x")).toThrow('never closed')
    expect(() => parseCurl('curl -k')).toThrow('no address')
  })
})

describe('user agents', () => {
  it.each([
    [
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36 Edg/140.0.0.0',
      ['Microsoft Edge', 'Windows 10 or 11', 'Computer', 'Blink'],
    ],
    [
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1',
      ['Safari', 'iOS 18.5', 'Phone · iPhone', 'WebKit'],
    ],
    [
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/140.0.1 Mobile/15E148 Safari/604.1',
      ['Chrome', 'iOS 18.5', 'Phone · iPhone', 'WebKit'],
    ],
    [
      'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36',
      ['Chrome', 'Android 10', 'Phone', 'Blink'],
    ],
    [
      'Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/25.0 Chrome/121.0.0.0 Mobile Safari/537.36',
      ['Samsung Internet', 'Android 14', 'Phone · SM-S918B', 'Blink'],
    ],
    [
      'Mozilla/5.0 (X11; Ubuntu; Linux x86_64; rv:139.0) Gecko/20100101 Firefox/139.0',
      ['Firefox', 'Ubuntu Linux', 'Computer', 'Gecko'],
    ],
    [
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Safari/605.1.15',
      ['Safari', 'macOS 10.15.7', 'Computer', 'WebKit'],
    ],
  ])('%s', (text, [browser, system, device, engine]) => {
    expect(readAgent(text)).toMatchObject({ browser, system, device, engine, bot: undefined })
  })

  it('knows programs that say what they are', () => {
    expect(readAgent('curl/8.5.0')).toMatchObject({ bot: 'curl', browser: 'None' })
    expect(
      readAgent('Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)').bot,
    ).toContain('Google')
  })
})

describe('reference lists', () => {
  it('finds status codes by number and by word', () => {
    expect(findStatus('404').map(({ code }) => code)).toEqual([404])
    expect(findStatus('5xx').every(({ code }) => code >= 500)).toBe(true)
    expect(findStatus('cloudflare').length).toBe(7)
    expect(new Set(STATUS_CODES.map(({ code }) => code)).size).toBe(STATUS_CODES.length)
  })

  it('finds types by ending, name and older spelling', () => {
    expect(findMime('.docx')[0].name).toBe('Word')
    expect(findMime('my.report.PDF').map(({ type }) => type)).toEqual(['application/pdf'])
    expect(findMime('application/x-javascript')[0].type).toBe('text/javascript')
    expect(findMime('js')[0].type).toBe('text/javascript')
    expect(new Set(MIME_TYPES.map(({ type }) => type)).size).toBe(MIME_TYPES.length)
    // the page promises this many
    expect(MIME_TYPES.length).toBeGreaterThan(130)
  })
})
