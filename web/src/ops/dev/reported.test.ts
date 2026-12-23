import { describe, expect, it } from 'vitest'
import { fromBase64, toBase64 } from './encode/base64'
import { readNumber } from './encode/number'
import { readable } from './encode/readable'
import { findHidden } from './encode/unicode'
import { decodeUrl, encodeUrl } from './encode/url'
import { formatCode, minifyCss } from './format/code'
import { quoteAttributes } from './format/html'
import { formatSql } from './format/sql'
import { formatXml, minifyXml, readXml } from './format/xml'
import { formatYaml } from './format/yaml'
import { jobs } from './jobs'
import { findHash, hashText } from './make/hash'
import { CLASHES, joinTemplates } from './make/gitignore'
import { makeKeys } from './make/keys'
import { lockText, unlockText } from './make/message'
import { findAscii } from './system/ascii'
import { readMode } from './system/chmod'
import { explainCron, nextRuns, parseCron } from './system/cron'
import { readVersion, writeVersion } from './system/semver'
import { kindOf, readNetwork } from './system/subnet'
import { readTime } from './system/time'
import { diffText } from './test/diff'
import { parseCurl, writeRequest } from './web/curl'
import { decodeJwt, signJwt, verifyJwt } from './web/jwt'
import { findMime } from './web/mimeTypes'
import { findStatus } from './web/statusCodes'
import { readAgent } from './web/userAgent'

/** Everything the people who tried these tools by hand found wrong, once each. */

const save = async (job: string, name: string, body: BlobPart, options: unknown) => {
  const [{ file, warning }] = await jobs.save({
    job: job as 'code',
    file: new File([body], name),
    options,
  })
  return { name: file.name, text: await file.text(), warning }
}

describe('encoding', () => {
  it('takes text for text, whatever letters are in it', () => {
    for (const text of ['Convert WEBP to PNG', 'ID3 tags explained', 'GIF89 is old']) {
      expect(readable(new TextEncoder().encode(text)).text).toBe(text)
    }
  })

  it('finds what hides behind a digit or a plain letter', () => {
    for (const mark of ['\u200D', '\uFE0F', '\uFE01', '\u2800', '\uFFF9', '\u{1D173}']) {
      expect(findHidden(`pass1${mark}2`), mark.codePointAt(0)!.toString(16)).toHaveLength(1)
      expect(findHidden(`a${mark}b`)).toHaveLength(1)
    }
    expect(findHidden('1\uFE0F\u20E3 ☎\uFE0F 辻\uFE00')).toEqual([])
  })

  it('writes + for a space in the query of an address and nowhere else', () => {
    const options = { part: 'address', plus: true } as const
    expect(encodeUrl('https://e.com/my%20file name?q=a b%20c', options).text).toBe(
      'https://e.com/my%20file%20name?q=a+b%20c',
    )
  })

  it('says when a % was left alone', () => {
    expect(decodeUrl('50%zz', { part: 'value', plus: false }).notes).toHaveLength(1)
  })

  it('does not read 1,5 as fifteen', () => {
    expect(() => readNumber('1,5', 10)).toThrow('Whole numbers only')
    expect(() => readNumber('0,005', 10)).toThrow('Whole numbers only')
    expect(readNumber('12,34,567', 10)).toBe(1234567n)
  })
})

describe('formatting', () => {
  it('leaves names alone where capitals matter', async () => {
    const text = 'CREATE TABLE Events (id UInt32, d DateTime); select Name from Events'
    const made = await formatSql(text, { kind: 'clickhouse', words: 'upper', indent: '2' })
    for (const word of ['Events', 'UInt32', 'DateTime', 'Name']) expect(made).toContain(word)
  })

  it('refuses a script that changes its delimiter', async () => {
    const text = 'select 1;\nDELIMITER $$\ncreate procedure p() begin select 1; end$$\nDELIMITER ;'
    await expect(
      formatSql(text, { kind: 'mysql', words: 'preserve', indent: '2' }),
    ).rejects.toThrow('DELIMITER cannot be laid out safely (line 2, column 1)')
  })

  it('reads an XML file the way it says it is stored', async () => {
    const start = new TextEncoder().encode('<?xml version="1.0" encoding="windows-1251"?><a>')
    const word = Uint8Array.of(0xcf, 0xf0, 0xe8, 0xe2, 0xe5, 0xf2)
    const bytes = Uint8Array.from([...start, ...word, ...new TextEncoder().encode('</a>')])
    const made = await save('xml', 'a.xml', bytes, { small: false, indent: '  ' })
    expect(made.text).toBe('<?xml version="1.0" encoding="UTF-8"?>\n<a>Привет</a>\n')
    expect(made.warning).toContain('windows-1251')
    const pasted = '<?xml version="1.0" encoding="windows-1251"?><a>Привет</a>'
    expect((await save('xml', 'a.xml', pasted, { small: false, indent: '' })).text).toContain(
      'Привет',
    )
  })

  it('keeps the spaces a drawing shows', () => {
    const text = '<svg><text><tspan>Kly</tspan><tspan>ro</tspan> <tspan>x</tspan></text></svg>'
    expect(formatXml(text, '  ')).toContain(text.slice(5, -6))
    expect(minifyXml(text)).toBe(text)
  })

  it('gets past an unfinished DOCTYPE at once', () => {
    const text = `<!DOCTYPE note [${'<!-- x -->'.repeat(500)}<a/>`
    const start = performance.now()
    expect(() => readXml(text)).toThrow('DOCTYPE is never closed')
    expect(performance.now() - start).toBeLessThan(500)
    expect(readXml('<!DOCTYPE a [<!ENTITY e "]>"><!-- ]> -->]><a>&e;</a>')).toHaveLength(4)
  })

  it('refuses what XML does not allow', () => {
    for (const text of [
      '<a>x&#1;</a>',
      '<a>\u0001</a>',
      '<!---><a/>',
      '<?xml version="1.0" standalone="maybe"?><a/>',
    ]) {
      expect(() => readXml(text), text).toThrow()
    }
  })

  it('reads HTML with values that have no quotes', async () => {
    const options = { language: 'html', indent: '2', width: 80 } as const
    expect(await formatCode('<a href=/about class=x>y</a>', options)).toBe(
      '<a href="/about" class="x">y</a>\n',
    )
    const kept = '<!-- <a b=/c> --><script>a = /<b c=\\/d>/</script><p title="a b=/c">'
    expect(quoteAttributes(kept)).toBe(kept)
  })

  it('keeps values with = and / in them whole', async () => {
    const options = { language: 'html', indent: '2', width: 80 } as const
    expect(await formatCode('<a href=page.php?id=5>x</a><img src=a/>', options)).toBe(
      '<a href="page.php?id=5">x</a><img src="a/" />\n',
    )
  })

  it('keeps the ends of comments for Outlook in one piece', async () => {
    const long = `<td style="${'padding:0;'.repeat(12)}">x</td>`
    const page = `<!--[if mso]><table><tr>${long}<![endif]--><p>${'word '.repeat(30)}</p><!--[if mso]></tr></table><![endif]-->`
    const made = await formatCode(page, { language: 'html', indent: '2', width: 80 })
    expect(made.match(/<!\[endif\]-->/g)).toHaveLength(2)
  })

  it('says so when a page shows its spaces as typed', async () => {
    const options = { language: 'html', indent: '2', width: 80 }
    const made = await save('code', 'a.html', '<p style="white-space:pre-wrap">a  b</p>', options)
    expect(made.warning).toContain('white-space: pre')
  })

  it.each([
    [
      '@media screen and/* x */(max-width:6px){a{b:c}}',
      '@media screen and/**/(max-width:6px){a{b:c}}',
    ],
    ['a{margin:0/**/.5em}', 'a{margin:0/**/.5em}'],
    ['.\\31  .b{c:d}', '.\\31  .b{c:d}'],
  ])('small CSS keeps %s apart', (from, to) => expect(minifyCss(from)).toBe(to))

  it('goes by the ending of a file, and keeps it', async () => {
    const options = { language: 'js', indent: '2', width: 80 }
    expect((await save('code', 'plain.ts', 'let a:number=1', options)).name).toBe('plain-tidy.ts')
    expect((await save('code', 'k.d.ts', 'declare const a:1', options)).name).toBe('k-tidy.d.ts')
    expect((await save('code', 'a.JSX', 'let a=<b/>', options)).name).toBe('a-tidy.jsx')
    const css = { language: 'css', indent: '2', width: 80 }
    expect((await save('code', 'a.scss', '$a:1;.b{c:$a}', css)).name).toBe('a-tidy.scss')
    await expect(save('code', 'a.scss', '$a:1;', { ...css, small: true })).rejects.toThrow('SCSS')
    expect((await save('yaml', 'w.yml', 'a:   1', { indent: 2 })).name).toBe('w-tidy.yml')
  })

  it('never drops a comment from YAML', () => {
    expect(() => formatYaml('web: # site\n\n# database below\n---\ndb: 1\n', 2)).toThrow(
      'losing a comment',
    )
    expect(formatYaml('a: "# not one"   # one\nb: |\n  # nor this\n', 2)).toContain('# one')
  })

  it('leaves what looks like a tag inside a text', () => {
    const text = 'a: |\n  x: !foo \n  y\n'
    expect(formatYaml(text, 2)).toBe(text)
  })

  it('keeps a selector that ends in a code apart from the next', async () => {
    expect(
      await formatCode('.\\31  .b{c:d}', { language: 'css', indent: '2', width: 80 }),
    ).toContain('.\\31  .b {')
  })

  it('lets other databases use the word delimiter', async () => {
    const text = "copy t from 's'\ndelimiter ',' gzip;"
    const style = { words: 'preserve', indent: '2' } as const
    expect(await formatSql(text, { kind: 'redshift', ...style })).toMatch(/delimiter/i)
  })

  it('tidies YAML with tags and with a version', () => {
    expect(formatYaml('a:   !!null\nb: !!binary   aGk=\n', 2)).toBe('a: !!null\nb: !!binary aGk=\n')
    expect(formatYaml('t: !!timestamp   2001-01-01\n', 2)).toBe('t: !!timestamp 2001-01-01\n')
    expect(formatYaml('%YAML 1.1\n---\na:   yes\n---\nb: 012\n', 2)).toBe(
      '%YAML 1.1\n---\na: yes\n---\nb: 012\n',
    )
  })
})

describe('testing and web', () => {
  const plain = { ignoreSpaces: false, ignoreCase: false }

  it('writes a last line without its line break as another line', () => {
    expect(diffText('a\nb', 'a\nb\nc', plain).patch).toContain(
      '-b\n\\ No newline at end of file\n+b\n+c\n\\ No newline at end of file\n',
    )
    const loose = { ignoreSpaces: true, ignoreCase: true }
    expect(diffText('a\nb', 'a\nb\nc', loose).patch).toContain('-b\n\\ No newline')
    expect(diffText('a\nb\nc', 'a\nb', plain).patch).toContain('+b\n\\ No newline at end of file\n')
  })

  it('keeps Windows line endings in a patch, and mentions a change of them', () => {
    expect(diffText('a\r\nb\r\n', 'a\r\nc\r\n', plain).patch).toContain('-b\r\n+c\r\n')
    expect(diffText('a\nb\n', 'a\r\nc\r\n', plain).note).toContain('The line endings differ too')
  })

  it('lines up long texts of the same line', () => {
    const lines = Array.from({ length: 2100 }, () => 'dup')
    const other = lines.map((line, i) => (i % 3 ? line : 'q'))
    const { rows, changed, added, removed } = diffText(lines.join('\n'), other.join('\n'), plain)
    expect(changed + added + removed).toBeLessThanOrEqual(1400)
    for (const { kind, left, right } of rows) {
      if (kind === 'change') expect(left?.parts).not.toEqual(right?.parts)
    }
  })

  const token = (payload: string, header = '{"alg":"HS256"}') =>
    [header, payload, 'x']
      .map((part) => toBase64(new TextEncoder().encode(part), { urlSafe: true }))
      .join('.')

  it('reads a date in quotes, and warns about it', () => {
    const { dates, warnings } = decodeJwt(token('{"exp":"1300819380"}'))
    expect(dates.state).toBe('expired')
    expect(warnings[0]).toContain('exp is text')
  })

  it('warns about crit and about a claim that is there twice', () => {
    const { warnings } = decodeJwt(token('{"exp":1,"exp":2}', '{"alg":"HS256","crit":["b64"]}'))
    expect(warnings.join()).toContain('exp is there twice')
    expect(warnings.join()).toContain('crit')
  })

  it('says when a key set lacks the key of the token', async () => {
    const keys = JSON.stringify({
      keys: [
        { kty: 'RSA', kid: 'a' },
        { kty: 'RSA', kid: 'b' },
      ],
    })
    const text = token('{}', '{"alg":"RS256","kid":"c"}')
    await expect(verifyJwt(text, { text: keys, base64: false })).rejects.toThrow(
      'None of the 2 keys',
    )
  })

  it('says that a date it cannot read is there', () => {
    for (const exp of ['"2020-01-01T00:00:00Z"', 'null', '[1]']) {
      const { dates, warnings } = decodeJwt(token(`{"exp":${exp}}`))
      expect(dates.text, exp).toContain('cannot be read')
      expect(warnings).toHaveLength(1)
    }
  })

  it('tries every key of a set that the token does not choose from', async () => {
    const pairs = await Promise.all([makeKeys('p256', ''), makeKeys('p256', '')])
    const keys = await Promise.all(
      pairs.map(async ({ publicPem }) => {
        const body = fromBase64(publicPem.replace(/-----[^-]+-----/g, '')) as BufferSource
        const kind = { name: 'ECDSA', namedCurve: 'P-256' }
        return crypto.subtle.exportKey(
          'jwk',
          await crypto.subtle.importKey('spki', body, kind, true, ['verify']),
        )
      }),
    )
    const made = await signJwt('{"alg":"ES256"}', '{}', 'ES256', {
      text: pairs[1].privatePem,
      base64: false,
    })
    expect(await verifyJwt(made, { text: JSON.stringify({ keys }), base64: false })).toBe(true)
    expect(
      await verifyJwt(made, { text: JSON.stringify({ keys: [keys[0]] }), base64: false }),
    ).toBe(false)
    for (const bad of ['{"keys":{"a":1}}', '{"keys":[null,5]}', '{}']) {
      await expect(verifyJwt(made, { text: bad, base64: false })).rejects.toThrow(/no (?:keys|kty)/)
    }
  })

  it('takes a secret that begins with {', async () => {
    const json = { text: '{"a":1}', base64: false }
    expect(await verifyJwt(await signJwt('{"alg":"HS256"}', '{}', 'HS256', json), json)).toBe(true)
    expect(await verifyJwt(token('{}'), { text: '{secret', base64: false })).toBe(false)
  })

  const python = (command: string) => writeRequest(parseCurl(command), 'python')
  it('says what of a curl command it cannot carry over', () => {
    expect(python('curl -IL x.y').text).toContain('allow_redirects=True')
    expect(python('curl x.y --data-urlencode n@f.txt').notes[0]).toContain('f.txt')
    expect(python("curl x.y -F 'f=<f.txt'").notes[0]).toContain('f.txt')
    expect(python("curl x.y -F 'f=@a.bin;filename=b.png;type=image/png'").text).toContain(
      '("b.png", open("a.bin", "rb"), "image/png")',
    )
    const parts = (command: string) => {
      const { body } = parseCurl(command)
      return body?.kind === 'form' ? body.parts : []
    }
    expect(parts(`curl x.y -F 'b="q;type=z"' -F 'c=x;y'`)).toMatchObject([
      { name: 'b', value: 'q;type=z' },
      { name: 'c', value: 'x' },
    ])
    expect(python('curl "x.y/{a,b}"').notes[0]).toContain('for each of the values')
    expect(python('curl x.y --retry 3 --connect-timeout 2').notes[0]).toContain(
      '--retry, --connect-timeout',
    )
    expect(python('curl x.y -u a:b --digest').notes[0]).toContain('--digest')
    expect(parseCurl("curl x.y -d a -H 'Content-Type:'").headers).toEqual([])
    expect(parseCurl("curl x.y -d $'\\xc3\\xa9\\n'").body).toEqual({ kind: 'text', text: 'é\n' })
  })

  it('finds what people look for', () => {
    const codes = (query: string) => findStatus(query).map(({ code }) => code)
    expect(codes('redirect')).toEqual(expect.arrayContaining([301, 302, 303, 307, 308]))
    expect(codes('timeout')).toEqual(expect.arrayContaining([408, 504, 522, 524]))
    expect(codes('HTTP 404')).toEqual([404])
    expect(codes('HTTP/1.1 503')).toEqual([503])
    expect(findMime('.graphql')[0].type).toBe('application/graphql')
    expect(
      readAgent('Mozilla/5.0 (Linux; Android 11; CUBOT NOTE 20) Chrome/120.0 Mobile').bot,
    ).toBeUndefined()
  })
})

describe('making', () => {
  it('knows a hash in every form it is pasted in', async () => {
    const hashes = await hashText('abc')
    const { hex, base64 } = hashes.find(({ id }) => id === 'sha256')!
    for (const pasted of [
      hex.toUpperCase(),
      `sha256=${hex}`,
      `sha256-${base64}`,
      `${hex}  abc.txt`,
      `${hex} *abc.txt`,
      base64.replace(/=+$/, ''),
      `SHA256 (abc.txt) = ${hex}`,
      `SHA2-256(abc.txt)= ${hex}`,
      `SHA256          ${hex.toUpperCase()}       C:\\abc.txt`,
      base64.replaceAll('+', '-').replaceAll('/', '_'),
    ]) {
      expect(findHash(pasted, hashes)?.id, pasted).toBe('sha256')
    }
    expect(findHash('abc', hashes)).toBeUndefined()
  })

  it('says of a message cut short that something is missing', async () => {
    const locked = await lockText('hi', 'pw')
    await expect(unlockText(locked.slice(0, 40), 'pw')).rejects.toThrow(
      'part of the message is missing',
    )
    expect(fromBase64(locked).length).toBeGreaterThan(40)
  }, 30_000)

  it('leaves out a .gitignore line that hides what another template needs', () => {
    const lines = (...ids: string[]) => joinTemplates(ids).split('\n')
    expect(lines('Python')).toContain('lib/')
    expect(lines('Python', 'Dart')).not.toContain('lib/')
    expect(lines('C', 'Node')).not.toContain('*.mod*')
    expect(lines('VisualStudio', 'Rails')).not.toContain('**/[Bb]in/*')
    expect(lines('VisualStudio', 'Rails')).toContain('**/[Bb]in/[Dd]ebug/')
    // a line that is no longer in its template would do nothing, quietly
    for (const { of, line } of CLASHES) expect(lines(of), `${of} ${line}`).toContain(line)
  })
})

describe('system', () => {
  const read = (text: string) => readTime(text, 'Asia/Kolkata').time

  it('reads a named zone only when its name has one meaning', () => {
    expect(read('Thu, 01 Jan 2026 09:30:00 EST')).toBe(Date.UTC(2026, 0, 1, 14, 30))
    expect(read('2026-01-01 09:30:00+00')).toBe(Date.UTC(2026, 0, 1, 9, 30))
    expect(read('Thu Jan 01 2026 09:30:00 GMT+0530 (India Standard Time)')).toBe(
      Date.UTC(2026, 0, 1, 4),
    )
    expect(read('Jan 1, 2026 9:30 PM')).toBe(Date.UTC(2026, 0, 1, 16))
    for (const name of ['IST', 'constructor', '__proto__']) {
      expect(() => read(`2026-01-01 09:30 ${name}`)).toThrow('not a time zone with one clear')
    }
    expect(() => read('2026-01-01 09:30 +05:99')).toThrow()
    expect(() => read('2026-01-01 09:30 IST')).toThrow('not a time zone with one clear meaning')
  })

  it('reads the dates that servers and programs write', () => {
    const utc = Date.UTC(2026, 0, 5, 9, 30, 12)
    for (const text of [
      '05/Jan/2026:15:00:12 +0530',
      '2026/01/05 15:00:12',
      'Mon Jan  5 15:00:12 2026',
      'Mon Jan  5 09:30:12 UTC 2026',
      '20260105T093012Z',
      'Monday, 5 January 2026 at 15:00:12 GMT+5:30',
    ]) {
      expect(read(text), text).toBe(utc)
    }
    expect(readTime('-000043-03-15T12:00:00+00:00', 'UTC').time).toBe(Date.UTC(-43, 2, 15, 12))
  })

  it('never guesses at a date', () => {
    expect(() => read('Janet 5 2026')).toThrow('not a timestamp')
    expect(() => read('05-06-2026')).toThrow('day or the month first')
    expect(() => read('Feb 30 2026')).toThrow('no such day')
    expect(() => read('5 Jan')).toThrow('not a timestamp')
    expect(() => read('hello 5')).toThrow('not a timestamp')
  })

  it('says of a schedule what it does', () => {
    expect(explainCron(parseCron('0 0 1-31 * 1'))).toBe('At 00:00, every day')
    expect(explainCron(parseCron('0 0 1 * 0-6'))).toBe('At 00:00, every day')
    expect(nextRuns(parseCron('0 0 29 2 *'), 'UTC', Date.UTC(2026, 0), 10)).toHaveLength(10)
    expect(nextRuns(parseCron('30 1 28 3 *'), 'Europe/London', Date.UTC(2027, 0), 1)).toEqual([
      Date.UTC(2027, 2, 28, 1),
    ])
  })

  it('describes the whole of a network', () => {
    expect(kindOf(readNetwork('192.168.0.0/8'))).toBe('Addresses of several kinds')
    expect(kindOf(readNetwork('0.0.0.0/0'))).toBe('Addresses of several kinds')
    expect(kindOf(readNetwork('192.168.4.0/22'))).toBe('Private')
    expect(kindOf(readNetwork('8.8.8.0/24'))).toBe('Public')
    expect(kindOf(readNetwork('2001::/16'))).toBe('Addresses of several kinds')
    expect(kindOf(readNetwork('2600::/32'))).toBe('Public')
    expect(() => readNetwork('10.0.0.5 0.0.0.0')).toThrow('Write /0 or /32')
  })

  it('keeps every digit of a pre-release', () => {
    const text = '1.0.0-20261223120000123456'
    expect(writeVersion(readVersion(text))).toBe(text)
  })

  it('finds a character in every way code writes it', () => {
    for (const query of ['0b1000001', '0o101', '&#65;', '&#x41;', 'U+0041']) {
      expect(
        findAscii(query).map(({ code }) => code),
        query,
      ).toEqual([65])
    }
    expect(findAscii('^C')[0].code).toBe(3)
    expect(findAscii('ctrl-c')[0].code).toBe(3)
    expect(findAscii('newline').map(({ code }) => code)).toEqual([10])
    expect(findAscii('1000001').map(({ code }) => code)).toEqual([65])
  })

  it('reads the mode it writes in words', () => {
    expect(readMode('u=rwx,g=rx,o=t')).toBe(0o1750)
    expect(readMode('u=rwxs,g=rx,o=')).toBe(0o4750)
  })
})
