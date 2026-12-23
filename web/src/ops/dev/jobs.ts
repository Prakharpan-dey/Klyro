import { parseJsonOrLines } from '../data/json/lines'
import { printJson } from '../data/json/print'
import { readText } from '../data/source'
import type { OutputFile } from '../types'
import { fromBase64, toBase64, type Base64Options } from './encode/base64'
import { fromBytesText, toBytesText, type ByteOptions } from './encode/bytes'
import { decodeUrl, encodeUrl, type UrlOptions } from './encode/url'
import { readable } from './encode/readable'
import type { EntityOptions } from './encode/entities'
import type { CodeOptions } from './format/code'
import type { SqlStyle } from './format/sql'
import { readDeclared } from './declared'
import { count, lineCount, toOutput, type Made } from './made'
import { diffText, type DiffOptions } from './test/diff'
import { parsePath, runPath } from './test/jsonPath'
import { testRegex, type RegexInput } from './test/regex'
import { CURL_TARGETS, parseCurl, writeRequest, type CurlTarget } from './web/curl'

/**
 * The developer tools' heavier work, by name. It runs in dev.worker.ts, so a
 * large file or a runaway pattern never holds up the page.
 */

interface Input<O> {
  file: File
  options: O
}

const LANGUAGES: Record<string, CodeOptions['language']> = {
  '.js': 'js',
  '.mjs': 'js',
  '.cjs': 'js',
  '.jsx': 'js',
  '.ts': 'ts',
  '.mts': 'ts',
  '.cts': 'ts',
  '.tsx': 'ts',
  '.html': 'html',
  '.htm': 'html',
  '.css': 'css',
  '.scss': 'scss',
  '.less': 'less',
}
/** Which of the three tools a language belongs to. */
const family = (language: CodeOptions['language']) =>
  ({ js: 'script', ts: 'script', html: 'page', css: 'style', scss: 'style', less: 'style' })[
    language
  ]

const letters = (text: string) => {
  let n = 0
  for (const _ of text) n++
  return count(n, 'character')
}

/** Text in, text out: each of these can be previewed and then saved. */
export const textJobs = {
  async base64({ file, options }: Input<Base64Options & { back: boolean }>): Promise<Made> {
    if (!options.back) {
      const text = toBase64(new Uint8Array(await file.arrayBuffer()), options)
      return { text, ending: '-base64.txt', facts: letters(text) }
    }
    const bytes = fromBase64((await readText(file)).text)
    const notes = bytes.length ? [] : ['There is nothing in it.']
    return { ...readable(bytes), notes, facts: count(bytes.length, 'byte') }
  },

  async url({ file, options }: Input<UrlOptions & { back: boolean }>): Promise<Made> {
    const { text, note } = await readText(file)
    const made = options.back ? decodeUrl(text, options) : encodeUrl(text, options)
    return {
      text: made.text,
      ending: options.back ? '-decoded.txt' : '-encoded.txt',
      notes: [note ?? '', ...(made.notes ?? [])],
      facts: letters(made.text),
    }
  },

  async entities({ file, options }: Input<EntityOptions & { back: boolean }>): Promise<Made> {
    // the list of names is large and only needed here
    const { escapeHtml, unescapeHtml } = await import('./encode/entities')
    const { text, note } = await readText(file)
    const notes = [note ?? '']
    let made: string
    if (options.back) {
      const { text: out, unknown } = unescapeHtml(text)
      made = out
      if (unknown.length) {
        notes.push(
          `${unknown.slice(0, 3).join(', ')}${unknown.length > 3 ? ` and ${unknown.length - 3} more` : ''} ${unknown.length === 1 ? 'is not a name' : 'are not names'} HTML knows, and stayed as written.`,
        )
      }
    } else made = escapeHtml(text, options)
    return {
      text: made,
      ending: options.back ? '-text.txt' : '-escaped.txt',
      notes,
      facts: letters(made),
    }
  },

  async bytes({ file, options }: Input<ByteOptions & { back: boolean }>): Promise<Made> {
    if (options.back) {
      const bytes = fromBytesText((await readText(file)).text, options.style)
      return { ...readable(bytes), facts: count(bytes.length, 'byte') }
    }
    const bytes = new Uint8Array(await file.arrayBuffer())
    return {
      text: toBytesText(bytes, options),
      ending: `-${options.style}.txt`,
      facts: count(bytes.length, 'byte'),
    }
  },

  async code({ file, options }: Input<CodeOptions & { small?: boolean }>): Promise<Made> {
    const { formatCode, minifyCss } = await import('./format/code')
    const { htmlNotes } = await import('./format/html')
    const { text, note } = await (options.language === 'html' ? readDeclared : readText)(file)
    // a file says by its ending what it is; the setting is for the rest
    const own = /(?:\.d)?\.(?:[cm]?[jt]s|[jt]sx|html?|css|scss|less)$/i
      .exec(file.name)?.[0]
      .toLowerCase()
    const known = own && LANGUAGES[own.replace(/^\.d/, '')]
    const language = known && family(known) === family(options.language) ? known : options.language
    const ending = known ? own : `.${language}`
    const type = { js: 'text/javascript', html: 'text/html', css: 'text/css' }[language as string]
    const extra = language === 'html' ? htmlNotes(text) : []
    if (options.small) {
      if (language !== 'css') {
        throw new Error(
          `Only plain CSS can be made small, and this is ${language === 'scss' ? 'SCSS' : 'Less'}. Turn it into CSS first`,
        )
      }
      // read in full first, so that broken CSS is reported and not squeezed
      await formatCode(text, { ...options, language })
      const made = minifyCss(text)
      const saved = text.length ? Math.round((1 - made.length / text.length) * 100) : 0
      return {
        text: made,
        ending: `.min${ending}`,
        type,
        notes: [note ?? ''],
        facts: `${saved}% smaller`,
      }
    }
    const made = await formatCode(text, { ...options, language })
    return {
      text: made,
      ending: `-tidy${ending}`,
      type: type ?? 'text/plain',
      notes: [note ?? '', ...extra, made === text ? 'It was tidy already; nothing changed.' : ''],
      facts: lineCount(made),
    }
  },

  async xml({ file, options }: Input<{ indent: string; small: boolean }>): Promise<Made> {
    const { formatXml, minifyXml } = await import('./format/xml')
    const { text, note } = await readDeclared(file)
    let made = options.small ? minifyXml(text) : formatXml(text, options.indent)
    // what is saved is UTF-8, so the first line has to say so
    const said = /^\s*<\?xml[^>]*?\sencoding\s*=\s*["']([\w.-]+)/i.exec(made)?.[1]
    const changed = said && !/^utf-?8$/i.test(said)
    if (changed) made = made.replace(said, 'UTF-8')
    const ending = /\.(svg|xsd|xsl|xslt|rss|atom|kml|gpx|plist|xhtml|wsdl)$/i.exec(file.name)?.[0]
    return {
      text: made,
      ending: `${options.small ? '-min' : '-tidy'}${ending ?? '.xml'}`,
      type: 'application/xml',
      notes: [
        note ?? '',
        changed ? `Its first line named ${said}. It is saved as UTF-8, and now says so.` : '',
        /<(?:\w+:)?html[\s>]/i.test(text)
          ? 'This is a web page. Spaces between its tags can show, and Format HTML minds them.'
          : '',
      ],
      facts: options.small ? letters(made) : lineCount(made),
    }
  },

  async sql({ file, options }: Input<SqlStyle>): Promise<Made> {
    const { formatSql } = await import('./format/sql')
    const { text, note } = await readText(file)
    const made = await formatSql(text, options)
    return {
      text: made,
      ending: '-tidy.sql',
      type: 'application/sql',
      notes: [note ?? ''],
      facts: lineCount(made),
    }
  },

  async yaml({ file, options }: Input<{ indent: number }>): Promise<Made> {
    const { formatYaml } = await import('./format/yaml')
    const { text, note } = await readText(file)
    const made = formatYaml(text, options.indent)
    return {
      text: made,
      ending: `-tidy${/\.yml$/i.test(file.name) ? '.yml' : '.yaml'}`,
      type: 'application/yaml',
      notes: [note ?? '', made === text ? 'It was tidy already; nothing changed.' : ''],
      facts: lineCount(made),
    }
  },

  async jsonPath({ file, options }: Input<{ path: string; paths: boolean }>): Promise<Made> {
    const query = parsePath(options.path.trim())
    const { text, note } = await readText(file)
    const { value } = parseJsonOrLines(text)
    const found = runPath(value, query)
    const made = options.paths
      ? found.map(({ path }) => `${path}\n`).join('')
      : `${printJson(
          found.map((each) => each.value),
          { indent: 2 },
        )}\n`
    return {
      text: made,
      ending: options.paths ? '-paths.txt' : '-found.json',
      type: options.paths ? 'text/plain' : 'application/json',
      notes: [note ?? '', found.length ? '' : 'Nothing in this JSON fits the path.'],
      facts: count(found.length, 'match').replace('matchs', 'matches'),
    }
  },

  async curl({ file, options }: Input<{ target: CurlTarget }>): Promise<Made> {
    const { text } = await readText(file)
    const { text: made, notes } = writeRequest(parseCurl(text), options.target)
    const ending = { fetch: '.js', axios: '.js', python: '.py', httpie: '.sh' }[options.target]
    const { label } = CURL_TARGETS.find(({ value }) => value === options.target)!
    return { text: made, ending: `-${options.target}${ending}`, notes, facts: label }
  },
} satisfies Record<string, (input: never) => Promise<Made>>

export type TextJobs = typeof textJobs
export type DevTextJob = keyof TextJobs
export type DevOptions<N extends DevTextJob> = Parameters<TextJobs[N]>[0]['options']

const PREVIEW_CHARS = 20_000

export interface MadeStart {
  text: string
  /** there is more of it than this */
  partial: boolean
  notes: string[]
  facts?: string
  /** set when what came out is a file and not text */
  file?: { name: string; size: number; type: string }
}

const run = (job: DevTextJob, file: File, options: unknown): Promise<Made> =>
  textJobs[job]({ file, options } as never)

export const jobs = {
  async save(input: { job: DevTextJob; file: File; options: unknown }): Promise<OutputFile[]> {
    return [toOutput(input.file, await run(input.job, input.file, input.options))]
  },

  async start(input: { job: DevTextJob; file: File; options: unknown }): Promise<MadeStart> {
    const made = await run(input.job, input.file, input.options)
    const { file } = toOutput(input.file, made)
    return {
      text: made.text.slice(0, PREVIEW_CHARS),
      partial: made.text.length > PREVIEW_CHARS,
      notes: (made.notes ?? []).filter(Boolean),
      facts: made.facts,
      file: made.bytes && { name: file.name, size: file.size, type: file.type },
    }
  },

  async regex(input: RegexInput) {
    return testRegex(input)
  },

  async diff(input: {
    before: string
    after: string
    options: DiffOptions
    names?: [string, string]
  }) {
    return diffText(input.before, input.after, input.options, input.names)
  },
} satisfies Record<string, (input: never) => Promise<unknown>>

export type DevJobs = typeof jobs
export type DevJob = keyof DevJobs
export type DevInput<N extends DevJob> = Parameters<DevJobs[N]>[0]
export type DevResult<N extends DevJob> = Awaited<ReturnType<DevJobs[N]>>
