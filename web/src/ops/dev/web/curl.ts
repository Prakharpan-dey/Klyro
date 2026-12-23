/** Reads a curl command and writes the same request in other languages. */

export interface Request {
  method: string
  url: string
  headers: [string, string][]
  body?: { kind: 'text'; text: string } | { kind: 'form'; parts: FormPart[] }
  user?: string
  insecure: boolean
  follow: boolean
  timeout?: number
  notes: string[]
}

interface FormPart {
  name: string
  value?: string
  file?: string
  /** what the file is called there, when that is not its own name */
  filename?: string
  /** the text comes out of this file */
  from?: string
  /** settings of this part that have no match here */
  left?: string[]
  type?: string
}

/** Splits a command the way a shell does, for both kinds of quotes and line ends. */
export function splitCommand(text: string): string[] {
  const words: string[] = []
  let word: string | undefined
  // copied from Windows' own prompt, ^ does what \ does elsewhere
  const caret = /\^\s*\n/.test(text) || /^\s*curl(\.exe)?\s+(-\S+\s+)*\^"/.test(text)
  const source = caret
    ? text.replace(/\^(\r?\n|[\s\S])/g, (_, c) => (/\n/.test(c) ? ' ' : c))
    : text
  for (let i = 0; i < source.length; i++) {
    const c = source[i]
    if (/\s/.test(c)) {
      if (word !== undefined) words.push(word)
      word = undefined
      continue
    }
    if (c === '\\' || (c === '`' && /\s*\n/y.test(source.slice(i + 1, i + 3)))) {
      const next = source[++i]
      if (next === '\r') i++
      else if (next !== '\n' && next !== undefined) word = (word ?? '') + next
      continue
    }
    if (c === "'" || (c === '$' && source[i + 1] === "'")) {
      const codes = c === '$'
      if (codes) i++
      let value = ''
      for (i++; source[i] !== "'"; i++) {
        if (i >= source.length) throw new Error("A ' in this command is never closed")
        if (!codes || source[i] !== '\\') {
          value += source[i]
          continue
        }
        const run = /(?:\\x[\da-f]{1,2}|\\[0-7]{1,3})+/iy
        run.lastIndex = i
        const bytes = run.exec(source)?.[0]
        if (bytes) {
          // these are bytes and not letters: \xc3\xa9 is one letter, é
          const each = [...bytes.matchAll(/\\x([\da-f]{1,2})|\\([0-7]{1,3})/gi)]
          value += new TextDecoder().decode(
            Uint8Array.from(each, ([, x, o]) => (x ? parseInt(x, 16) : parseInt(o, 8))),
          )
          i += bytes.length - 1
          continue
        }
        const code = /\\(?:u([\da-f]{1,4})|([\s\S]))/iy
        code.lastIndex = i
        const [whole, u, plain] = code.exec(source)!
        value += u
          ? String.fromCharCode(parseInt(u, 16))
          : ({ n: '\n', r: '\r', t: '\t', a: '\x07', b: '\b', e: '\x1b', f: '\f', v: '\v' }[
              plain
            ] ?? plain)
        i += whole.length - 1
      }
      word = (word ?? '') + value
      continue
    }
    if (c === '"') {
      let value = ''
      for (i++; source[i] !== '"'; i++) {
        if (i >= source.length) throw new Error('A " in this command is never closed')
        if (source[i] === '\\' && /["\\$`\n]/.test(source[i + 1] ?? '')) {
          i++
          if (source[i] !== '\n') value += source[i]
        } else value += source[i]
      }
      word = (word ?? '') + value
      continue
    }
    if (word === undefined && /[|;&>]/.test(c)) break
    word = (word ?? '') + c
  }
  if (word !== undefined) words.push(word)
  return words
}

/** Options that take a value, by their one-letter name. */
const SHORT: Record<string, string> = {
  X: 'request',
  H: 'header',
  d: 'data',
  F: 'form',
  u: 'user',
  b: 'cookie',
  A: 'user-agent',
  e: 'referer',
  m: 'max-time',
  o: 'output',
  x: 'proxy',
  w: 'write-out',
  c: 'cookie-jar',
  T: 'upload-file',
  E: 'cert',
  r: 'range',
  K: 'config',
  D: 'dump-header',
  Y: 'speed-limit',
  y: 'speed-time',
  z: 'time-cond',
  C: 'continue-at',
}
const FLAGS: Record<string, string> = {
  G: 'get',
  I: 'head',
  k: 'insecure',
  L: 'location',
  s: 'silent',
  S: 'show-error',
  v: 'verbose',
  i: 'include',
  f: 'fail',
  g: 'globoff',
  N: 'no-buffer',
  O: 'remote-name',
  n: 'netrc',
  '0': 'http1.0',
  '1': 'tlsv1',
  '4': 'ipv4',
  '6': 'ipv6',
  '#': 'progress-bar',
}
/** They change what is shown or kept, not what is asked for. */
const QUIET = new Set(
  'silent show-error verbose include fail no-buffer remote-name compressed progress-bar output write-out http1.0 http1.1 http2 http3 ipv4 ipv6 tlsv1 tlsv1.2 tlsv1.3 fail-with-body cookie-jar dump-header url no-progress-meter http2-prior-knowledge remote-header-name create-dirs styled-output parallel trace trace-ascii'.split(
    ' ',
  ),
)
const WITH_VALUE = new Set([
  ...Object.values(SHORT),
  ...'data-raw data-binary data-ascii data-urlencode json form-string url oauth2-bearer connect-timeout retry retry-delay retry-max-time key cacert capath cert-type key-type resolve interface limit-rate max-redirs proxy-user noproxy ciphers trace trace-ascii aws-sigv4 unix-socket keepalive-time tls-max connect-to dns-servers url-query expect100-timeout request-target'.split(
    ' ',
  ),
])

export function parseCurl(text: string): Request {
  const words = splitCommand(text.trim().replace(/^[$>#%]\s+/, ''))
  const at = words.findIndex((word) => /^(?:.*[\\/])?curl(?:\.exe)?$/i.test(word))
  if (at < 0) throw new Error('This does not start with curl')

  const headers: [string, string][] = []
  const data: string[] = []
  const query: string[] = []
  const form: FormPart[] = []
  const urls: string[] = []
  const notes: string[] = []
  const left = new Set<string>()
  let method: string | undefined
  let globs = true
  let user: string | undefined
  let timeout: number | undefined
  const without = new Set<string>()
  let [get, head, insecure, follow, json, upload] = [false, false, false, false, false, false]

  const option = (name: string, value: string) => {
    if (name === 'request') method = value.toUpperCase()
    else if (name === 'url') urls.push(value)
    else if (name === 'header') {
      // "Name;" sends it empty, and "Name:" takes it away
      const found = /^([^:;]+)(?::\s*([\s\S]*)|;)$/.exec(value)
      const taken = /^([^:;]+):\s*$/.exec(value)?.[1].trim().toLowerCase()
      if (value.startsWith('@')) left.add('--header with a file')
      else if (taken) without.add(taken)
      else if (found && (found[2] || value.endsWith(';'))) {
        headers.push([found[1].trim(), (found[2] ?? '').trim()])
      }
    } else if (name === 'cookie') {
      if (value.includes('=')) headers.push(['Cookie', value])
      else left.add('--cookie with a file')
    } else if (name === 'user-agent') headers.push(['User-Agent', value])
    else if (name === 'referer') headers.push(['Referer', value.replace(/;auto$/, '')])
    else if (name === 'oauth2-bearer') headers.push(['Authorization', `Bearer ${value}`])
    else if (name === 'user') user = value
    else if (name === 'max-time') timeout = Number(value) || undefined
    else if (name === 'range') headers.push(['Range', `bytes=${value}`])
    else if (name === 'url-query') query.push(urlencode(value.replace(/^\+/, '')))
    else if (/^data|^json$/.test(name)) {
      if (name === 'json') json = true
      const from = name === 'data-urlencode' ? /^([^=@]*)@(.+)$/.exec(value) : null
      if (from) {
        notes.push(`A value is read from the file ${from[2]}; put its text in yourself, encoded.`)
        data.push(`${from[1] ? `${from[1]}=` : ''}<${from[2]}>`)
      } else if (name === 'data-urlencode') data.push(urlencode(value))
      else if (value.startsWith('@') && name !== 'data-raw') {
        notes.push(`The body is read from the file ${value.slice(1)}; put its text in yourself.`)
        data.push(`<${value.slice(1)}>`)
      } else data.push(value)
    } else if (name === 'form' || name === 'form-string') {
      const part = formPart(value, name)
      form.push(part)
      if (part.left) notes.push(`${part.name}: left out ${part.left.join(', ')}.`)
      if (part.from) {
        notes.push(`${part.name} is read from the file ${part.from}; put its text in yourself.`)
      }
    } else if (name === 'upload-file') {
      upload = true
      notes.push(`The body is read from the file ${value}; put its text in yourself.`)
      data.push(`<${value}>`)
    } else if (!QUIET.has(name)) left.add(`--${name}`)
  }
  const flag = (name: string) => {
    if (name === 'get') get = true
    else if (name === 'head') head = true
    else if (name === 'globoff') globs = false
    else if (name === 'insecure') insecure = true
    else if (name === 'location' || name === 'location-trusted') follow = true
    else if (name === 'next') left.add('--next, and the requests after it')
    else if (!QUIET.has(name)) left.add(`--${name}`)
  }

  const rest = words.slice(at + 1)
  for (let i = 0; i < rest.length; i++) {
    const word = rest[i]
    const value = (name: string) => {
      const next = rest[++i]
      if (next === undefined) throw new Error(`${name} needs a value after it`)
      return next
    }
    if (word === '--next' || word === '-:') {
      flag('next')
      break
    }
    if (word.startsWith('--') && word.length > 2) {
      const name = word.slice(2)
      if (WITH_VALUE.has(name)) option(name, value(word))
      else flag(name.replace(/^no-(?!progress|buffer)/, 'quiet-no-'))
    } else if (/^-./.test(word)) {
      // letters run together: -sSLX POST, and -XPOST
      for (let j = 1; j < word.length; j++) {
        const letter = word[j]
        if (SHORT[letter]) {
          option(SHORT[letter], word.slice(j + 1) || value(`-${letter}`))
          break
        }
        flag(FLAGS[letter] ?? letter)
      }
    } else urls.push(word)
  }
  left.delete('--quiet-no-keepalive')

  if (!urls.length) throw new Error('There is no address in this command')
  if (urls.length > 1) notes.push('Only the first address is used.')
  if (globs && /\{[^}]*,[^}]*\}|\[\w+-\w+(:\d+)?\]/.test(urls[0])) {
    notes.push(
      'curl would send a request for each of the values in { } or [ ]; here the address is used as written.',
    )
  }
  let url = /^[a-z][a-z\d+.-]*:\/\//i.test(urls[0]) ? urls[0] : `http://${urls[0]}`
  const joined = data.join(json ? '' : '&')
  if (get && data.length) query.push(joined)
  if (query.length) {
    const [front, hash] = url.split(/(?=#)/)
    url = `${front}${front.includes('?') ? '&' : '?'}${query.join('&')}${hash ?? ''}`
  }
  const has = (name: string) => headers.some(([key]) => key.toLowerCase() === name)
  let body: Request['body']
  if (form.length) {
    body = { kind: 'form', parts: form }
    // the line that parts the pieces is made anew each time, so this cannot be copied over
    const i = headers.findIndex(([key]) => key.toLowerCase() === 'content-type')
    if (i >= 0) headers.splice(i, 1)
  } else if (data.length && !get) {
    body = { kind: 'text', text: joined }
    const free = (name: string) => !has(name) && !without.has(name)
    if (json) {
      if (free('content-type')) headers.push(['Content-Type', 'application/json'])
      if (free('accept')) headers.push(['Accept', 'application/json'])
    } else if (free('content-type') && !upload) {
      headers.push(['Content-Type', 'application/x-www-form-urlencoded'])
    }
  }
  if (without.has('content-type') && body) {
    notes.push('The command sends no Content-Type; fetch and Axios add one of their own.')
  }
  for (const way of ['--digest', '--ntlm', '--negotiate']) {
    if (!left.delete(way)) continue
    notes.push(
      `${way} signs in in a way of its own; here it became an ordinary (Basic) sign-in, which may be refused.`,
    )
  }
  if (left.size) notes.push(`Left out, as they have no match here: ${[...left].join(', ')}.`)
  return {
    method: method ?? (head ? 'HEAD' : upload ? 'PUT' : body ? 'POST' : 'GET'),
    url,
    headers,
    body,
    user,
    insecure,
    follow,
    timeout,
    notes,
  }
}

const urlencode = (value: string) => {
  const [, name, text] = /^(?:([^=@]*)=)?([\s\S]*)$/.exec(value)!
  const made = encodeURIComponent(text).replace(
    /[!'()*]/g,
    (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`,
  )
  return name ? `${name}=${made}` : made
}

function formPart(value: string, option: string): FormPart {
  const [, name, given] = /^([^=]*)=?([\s\S]*)$/.exec(value)!
  if (option === 'form-string') return { name, value: given }
  const lead = /^[@<]/.exec(given)?.[0] ?? ''
  const [text, after] = formWord(given.slice(lead.length))
  const part: FormPart = { name }
  let rest = after
  while (rest.startsWith(';')) {
    const [, key, more] = /^;\s*(?:(\w+)=)?([\s\S]*)$/.exec(rest)!
    const [word, next] = formWord(more)
    if (key === 'type') part.type = word
    else if (key === 'filename') part.filename = word
    else if (key) part.left = [...(part.left ?? []), key]
    rest = next
  }
  if (rest) part.left = [...(part.left ?? []), 'a second file']
  if (lead === '@') return { ...part, file: text }
  return lead ? { ...part, value: `<${text}>`, from: text } : { ...part, value: text }
}

/** Up to the next ; or , unless it is in quotes, where \\ stands before a quote. */
function formWord(text: string): [word: string, rest: string] {
  const quoted = /^\s*"((?:\\[\s\S]|[^"\\])*)"[^;,]*/.exec(text)
  if (quoted) return [quoted[1].replace(/\\(["\\])/g, '$1'), text.slice(quoted[0].length)]
  const end = text.search(/;/)
  return end < 0 ? [text, ''] : [text.slice(0, end), text.slice(end)]
}

export const CURL_TARGETS = [
  { value: 'fetch', label: 'fetch' },
  { value: 'axios', label: 'Axios' },
  { value: 'python', label: 'Python' },
  { value: 'httpie', label: 'HTTPie' },
] as const
export type CurlTarget = (typeof CURL_TARGETS)[number]['value']

const js = (text: string) =>
  `'${text
    .replace(/[\\']/g, '\\$&')
    .replaceAll('\n', '\\n')
    .replaceAll('\r', '\\r')
    .replace(/[\u2028\u2029]/g, (c) => `\\u${c.charCodeAt(0).toString(16)}`)}'`
/** Python reads JSON's own spelling of text, all but the pairs emoji are written as. */
const py = (text: string) => JSON.stringify(text)
const shell = (text: string) =>
  /^[\w@%+=:,./-]+$/.test(text) ? text : `'${text.replaceAll("'", `'\\''`)}'`
const fileName = (path: string) => path.split(/[\\/]/).at(-1)!

/** A JSON body as an object in the code, when writing it so loses nothing. */
function jsonBody(request: Request): string | undefined {
  const type = request.headers.find(([name]) => name.toLowerCase() === 'content-type')?.[1] ?? ''
  if (request.body?.kind !== 'text' || !/\bjson\b/i.test(type)) return undefined
  try {
    const value: unknown = JSON.parse(request.body.text)
    if (value === null || typeof value !== 'object') return undefined
    // spaces apart, it has to come back the same: long numbers and repeated keys do not
    const plain = request.body.text.replace(/"(?:\\.|[^"\\])*"|\s+/g, (m) =>
      m[0] === '"' ? m : '',
    )
    return JSON.stringify(value) === plain ? JSON.stringify(value, null, 2) : undefined
  } catch {
    return undefined
  }
}

const deeper = (text: string, by = '  ') => text.replaceAll('\n', `\n${by}`)

function basic(user: string): string {
  const bytes = new TextEncoder().encode(user.includes(':') ? user : `${user}:`)
  return `Basic ${btoa(String.fromCharCode(...bytes))}`
}

/** Names once each, as an object needs; the same name twice is joined as the standard allows. */
function headerPairs(headers: [string, string][]): [string, string][] {
  const out: [string, string][] = []
  for (const [name, value] of headers) {
    const known = out.find(([key]) => key.toLowerCase() === name.toLowerCase())
    if (known) known[1] += (name.toLowerCase() === 'cookie' ? '; ' : ', ') + value
    else out.push([name, value])
  }
  return out
}

function formLines(parts: FormPart[], notes: string[]): string[] {
  const lines = ['const form = new FormData()']
  for (const { name, value, file, filename, type } of parts) {
    if (file === undefined && type) {
      notes.push(
        `${name} goes without its type, ${type}: a form in JavaScript cannot give text one.`,
      )
    }
    if (file === undefined) lines.push(`form.append(${js(name)}, ${js(value ?? '')})`)
    else {
      lines.push(
        `form.append(${js(name)}, fileInput.files[0], ${js(filename ?? fileName(file))}) // ${file.replace(/\s+/g, ' ')}`,
      )
    }
  }
  if (parts.some(({ file }) => file !== undefined)) {
    notes.push('Give the form a file of your own: fileInput stands for an <input type="file">.')
  }
  return [...lines, '']
}

export function writeRequest(
  request: Request,
  target: CurlTarget,
): { text: string; notes: string[] } {
  const notes = [...request.notes]
  const { method, url, body } = request
  const headers = headerPairs(request.headers)
  const json = jsonBody(request)

  if (target === 'python') return { text: writePython(request, headers, json, notes), notes }
  if (target === 'httpie') return { text: writeHttpie(request, headers), notes }

  if (request.user && !headers.some(([name]) => /^authorization$/i.test(name))) {
    headers.push(['Authorization', basic(request.user)])
  }
  if (request.insecure) notes.push('Browsers have no way to skip the certificate check (-k).')
  if (
    headers.some(([name]) =>
      /^(cookie|user-agent|referer|host|origin|accept-encoding)$/i.test(name),
    )
  ) {
    notes.push('A browser sets Cookie, User-Agent and a few others itself; in Node.js these work.')
  }
  const lines: string[] = []
  if (body?.kind === 'form') lines.push(...formLines(body.parts, notes))
  const options: string[] = []
  const pairs = headers.map(([name, value]) => `${js(name)}: ${js(value)},`)
  const headerBlock = pairs.length ? `headers: {\n    ${pairs.join('\n    ')}\n  },` : ''

  if (target === 'fetch') {
    if (method !== 'GET') options.push(`method: ${js(method)},`)
    if (headerBlock) options.push(headerBlock)
    if (body?.kind === 'form') options.push('body: form,')
    else if (json) options.push(`body: JSON.stringify(${deeper(json)}),`)
    else if (body) options.push(`body: ${js(body.text)},`)
    if (!request.follow) options.push(`redirect: 'manual',`)
    if (request.timeout) options.push(`signal: AbortSignal.timeout(${request.timeout * 1000}),`)
    if (body && /^(GET|HEAD)$/.test(method)) {
      notes.push(`fetch cannot send a body with ${method}, though curl does.`)
    }
    lines.push(
      options.length
        ? `const response = await fetch(${js(url)}, {\n  ${options.join('\n  ')}\n})`
        : `const response = await fetch(${js(url)})`,
      'console.log(response.status, await response.text())',
    )
    return { text: `${lines.join('\n')}\n`, notes }
  }

  options.push(`method: ${js(method.toLowerCase())},`, `url: ${js(url)},`)
  if (headerBlock) options.push(headerBlock)
  if (body?.kind === 'form') options.push('data: form,')
  else if (json) options.push(`data: ${deeper(json)},`)
  else if (body) options.push(`data: ${js(body.text)},`)
  if (!request.follow) options.push('maxRedirects: 0,')
  // curl shows an answer whatever its status, where Axios would throw
  options.push('validateStatus: () => true,')
  if (request.timeout) options.push(`timeout: ${request.timeout * 1000},`)
  lines.unshift(`import axios from 'axios'`, '')
  lines.push(
    `const response = await axios({\n  ${options.join('\n  ')}\n})`,
    'console.log(response.status, response.data)',
  )
  return { text: `${lines.join('\n')}\n`, notes }
}

function writePython(
  request: Request,
  headers: [string, string][],
  json: string | undefined,
  notes: string[],
): string {
  const { method, url, body, user } = request
  const known = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'].includes(method)
  const args = known ? [py(url)] : [py(method), py(url)]
  const lines = ['import requests', '']
  if (headers.length) {
    lines.push(`headers = {\n${headers.map(([n, v]) => `    ${py(n)}: ${py(v)},`).join('\n')}\n}`)
  }
  if (body?.kind === 'text') {
    // json= would write the spaces its own way, so the text goes as it is
    lines.push(
      json
        ? `data = ${pythonValue(JSON.parse(json))}`
        : `data = ${py(body.text)}${/[^\0-\x7f]/.test(body.text) ? '.encode()' : ''}`,
    )
  } else if (body) {
    const parts = body.parts.map(({ name, value, file, filename, type }) => {
      const kind = type ? `, ${py(type)}` : ''
      return file === undefined
        ? `    (${py(name)}, (None, ${py(value ?? '')}${kind})),`
        : `    (${py(name)}, (${py(filename ?? fileName(file))}, open(${py(file)}, "rb")${kind})),`
    })
    lines.push(`files = [\n${parts.join('\n')}\n]`)
  }
  if (lines.length > 2) lines.push('')
  if (headers.length) args.push('headers=headers')
  if (body?.kind === 'text') args.push(json ? 'json=data' : 'data=data')
  if (body?.kind === 'form') args.push('files=files')
  if (user) {
    const at = user.indexOf(':')
    args.push(
      `auth=(${py(at < 0 ? user : user.slice(0, at))}, ${py(at < 0 ? '' : user.slice(at + 1))})`,
    )
    if (at < 0) notes.push('curl would ask for the password; add it in the code.')
  }
  if (request.insecure) args.push('verify=False')
  // requests follows on its own, except with HEAD
  if (method === 'HEAD' ? request.follow : !request.follow) {
    args.push(`allow_redirects=${request.follow ? 'True' : 'False'}`)
  }
  if (request.timeout) args.push(`timeout=${request.timeout}`)
  const call = known ? method.toLowerCase() : 'request'
  lines.push(
    args.length < 3
      ? `response = requests.${call}(${args.join(', ')})`
      : `response = requests.${call}(\n${args.map((a) => `    ${a},`).join('\n')}\n)`,
    'print(response.status_code, response.text)',
  )
  return `${lines.join('\n')}\n`
}

function pythonValue(value: unknown, lead = ''): string {
  if (value === null) return 'None'
  if (typeof value === 'boolean') return value ? 'True' : 'False'
  if (typeof value !== 'object') return JSON.stringify(value)
  const inner = `${lead}    `
  const list = Array.isArray(value)
  const each = list
    ? value.map((v) => `${inner}${pythonValue(v, inner)},`)
    : Object.entries(value).map(([k, v]) => `${inner}${py(k)}: ${pythonValue(v, inner)},`)
  const [open, close] = list ? '[]' : '{}'
  return each.length ? `${open}\n${each.join('\n')}\n${lead}${close}` : open + close
}

function writeHttpie(request: Request, headers: [string, string][]): string {
  const { method, url, body, user } = request
  const words = ['http']
  if (request.follow) words.push('--follow')
  if (request.insecure) words.push('--verify=no')
  if (request.timeout) words.push(`--timeout=${request.timeout}`)
  if (user) words.push('-a', shell(user))
  if (body?.kind === 'form') words.push('--multipart')
  else if (body) words.push('--raw', shell(body.text))
  words.push(method, shell(url))
  for (const [name, value] of headers) words.push(shell(value ? `${name}:${value}` : `${name};`))
  if (body?.kind === 'form') {
    for (const { name, value, file, filename, type } of body.parts) {
      const key = name.replace(/[\\:=@]/g, '\\$&')
      words.push(
        shell(
          file === undefined
            ? `${key}=${value}`
            : `${key}@${file}${type ? `;type=${type}` : ''}${filename ? `;filename=${filename}` : ''}`,
        ),
      )
    }
  }
  if (words.length > 8) {
    const lines: string[] = []
    for (const word of words) {
      const last = lines.at(-1)
      if (last === undefined || last.length + word.length > 70) lines.push(word)
      else lines[lines.length - 1] = `${last} ${word}`
    }
    return `${lines.join(' \\\n  ')}\n`
  }
  return `${words.join(' ')}\n`
}
