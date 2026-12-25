import type { OutputFile, Progress } from '../types'
import { EmptyDocumentError } from './docxToPdf'
import { paragraphsToPdf, type LayoutParams, type Paragraph } from './layout'

/**
 * Reads Rich Text Format.
 *
 * RTF is not markup — it is a stream of `\control` words, braces for grouping
 * and literal text, written in 1987 and still what "Save as .rtf" produces. The
 * parts that matter here are few: `\par` ends a paragraph, `\b` and `\i` switch
 * styling on and off, `\'xx` is a byte in the current code page, and a control
 * word starting a group marked `\*` introduces something optional that can be
 * skipped wholesale.
 *
 * Everything else — fonts, colours, tables, embedded objects — is dropped, and
 * the tool copy says so.
 */

interface State {
  bold: boolean
  italic: boolean
  /** a group that should not be printed at all, e.g. \\*\\generator */
  skip: boolean
  /** hidden or deleted text */
  hidden: boolean
  /** inside the list of fonts */
  fonts: boolean
  font: number
  /** how many stand-ins for old programs follow a letter given by its number */
  standIns: number
}

/** Control words whose group holds metadata rather than body text. */
const SKIP_GROUPS = new Set([
  'fonttbl',
  'colortbl',
  'stylesheet',
  'info',
  'pict',
  'object',
  'header',
  'headerf',
  'headerl',
  'headerr',
  'footer',
  'footerf',
  'footerl',
  'footerr',
  'footnote',
  'xe',
  'tc',
  'shprslt',
  'nonesttables',
  'listtable',
  'listoverridetable',
  'rsidtbl',
  'generator',
  'themedata',
  'colorschememapping',
  'latentstyles',
  'datastore',
])

const SYMBOLS: Record<string, string> = {
  tab: ' ',
  lquote: '‘',
  rquote: '’',
  ldblquote: '“',
  rdblquote: '”',
  endash: '–',
  emdash: '—',
  bullet: '•',
  zwj: '\u200d',
  zwnj: '\u200c',
  // the names Word itself often uses for the two above
  zwnbo: '\u200d',
  zwbo: '\u200c',
  enspace: ' ',
  emspace: ' ',
  qmspace: ' ',
}

/** The Windows code page of each character set a font can have; bytes are read by it. */
const PAGES: Record<number, string> = {
  128: 'shift_jis',
  129: 'euc-kr',
  134: 'gbk',
  136: 'big5',
  161: 'windows-1253',
  162: 'windows-1254',
  163: 'windows-1258',
  177: 'windows-1255',
  178: 'windows-1256',
  186: 'windows-1257',
  204: 'windows-1251',
  222: 'windows-874',
  238: 'windows-1250',
}

/** Pages whose letters take two bytes have names of their own. */
const WIDE: Record<string, string> = { 932: 'shift_jis', 936: 'gbk', 949: 'euc-kr', 950: 'big5' }

function decoderFor(page: string): TextDecoder {
  try {
    return new TextDecoder(page)
  } catch {
    return new TextDecoder('windows-1252')
  }
}

export function rtfToParagraphs(rtf: string): Paragraph[] {
  const out: Paragraph[] = []
  const stack: State[] = []
  const page = /\\ansicpg(\d+)/.exec(rtf.slice(0, 500))?.[1] ?? '1252'
  const mac = page === '10000' || /^[^]{0,60}\\mac\b/.test(rtf)
  const usual = decoderFor(mac ? 'macintosh' : (WIDE[page] ?? `windows-${page}`))
  const decoders = new Map<number, TextDecoder>()
  const symbols = new Set<number>()
  let plainFont = 0
  let state: State = {
    bold: false,
    italic: false,
    skip: false,
    hidden: false,
    fonts: false,
    font: 0,
    standIns: 1,
  }
  let buffer = ''
  let heading = 0
  let passOver = 0
  // one style for a paragraph: bold when all of it is
  let bold = true
  let italic = true

  const add = (text: string) => {
    if (state.skip || state.hidden) return
    // some programs leave the stand-in out, so a space is taken for text
    if (passOver && text !== ' ') {
      passOver--
      return
    }
    passOver = 0
    buffer += text
    if (!text.trim()) return
    bold &&= state.bold
    italic &&= state.italic
  }

  const flush = () => {
    // a note or a text box has paragraphs of its own, which do not end this one
    if (state.skip) return
    const text = buffer.replace(/\s+/g, ' ').trim()
    if (text) {
      const style: Paragraph['style'] =
        heading === 1 ? 'h1' : heading === 2 ? 'h2' : heading >= 3 ? 'h3' : 'body'
      out.push({ text, style, bold, italic })
    }
    buffer = ''
    bold = true
    italic = true
  }

  for (let i = 0; i < rtf.length; i++) {
    const char = rtf[i]

    if (char === '{') {
      passOver = 0
      stack.push({ ...state })
      continue
    }

    if (char === '}') {
      passOver = 0
      state = stack.pop() ?? state
      continue
    }

    if (char === '\\') {
      const next = rtf[i + 1]

      // an escaped brace, backslash or a hex byte
      if (next === '{' || next === '}' || next === '\\') {
        add(next)
        i += 1
        continue
      }
      if (next === "'") {
        const code = Number.parseInt(rtf.slice(i + 2, i + 4), 16)
        // fonts of symbols keep their bullet here
        if (symbols.has(state.font) && code === 0xb7) add('•')
        else if (passOver) passOver--
        else if (Number.isFinite(code) && !state.skip) {
          // the first half of a letter gives nothing yet
          const decoder = decoders.get(state.font) ?? usual
          add(decoder.decode(new Uint8Array([code]), { stream: true }))
        }
        i += 3
        continue
      }
      if (next === '*') {
        state.skip = true
        i += 1
        continue
      }

      // a space and a hyphen that hold a line together, and a place to break a word
      if (next === '~' || next === '_' || next === '-') {
        if (next !== '-') add(next === '~' ? ' ' : '-')
        i += 1
        continue
      }
      if (next === '\n' || next === '\r') {
        flush()
        i += 1
        continue
      }

      const word = /^([a-zA-Z]+)(-?\d+)? ?/.exec(rtf.slice(i + 1))
      if (!word) continue
      i += word[0].length
      const name = word[1]
      const value = word[2] === undefined ? undefined : Number(word[2])

      if (name !== 'u') passOver = 0
      if (SKIP_GROUPS.has(name)) {
        state.skip = true
        state.fonts = name === 'fonttbl'
        continue
      }

      if (Object.hasOwn(SYMBOLS, name)) {
        add(SYMBOLS[name])
        continue
      }

      switch (name) {
        case 'par':
        case 'line':
        case 'cell':
        case 'nestcell':
        case 'row':
        case 'sect':
          flush()
          break
        case 'pard':
          if (!state.skip) heading = 0
          break
        case 'page':
          flush()
          out.push({ text: '', style: 'break' })
          break
        case 'b':
          state.bold = value !== 0
          break
        case 'i':
          state.italic = value !== 0
          break
        case 'plain':
          state.bold = false
          state.italic = false
          state.hidden = false
          state.font = plainFont
          break
        case 'outlinelevel':
          if (!state.skip) heading = (value ?? 0) + 1
          break
        case 'v':
        case 'deleted':
          state.hidden = value !== 0
          break
        case 'deff':
          plainFont = value ?? 0
          state.font = plainFont
          break
        case 'f':
          state.font = value ?? 0
          break
        case 'fcharset':
          if (!state.fonts || value === undefined) break
          if (value === 2) symbols.add(state.font)
          else if (PAGES[value]) decoders.set(state.font, decoderFor(PAGES[value]))
          break
        case 'uc':
          state.standIns = value ?? 1
          break
        case 'u':
          // numbers past 32767 are written as negative ones
          passOver = 0
          if (value !== undefined) {
            const unit = value & 0xffff
            add(unit === 0xf0b7 ? '•' : String.fromCharCode(unit))
          }
          passOver = state.standIns
          break
        default:
          break
      }
      continue
    }

    if (char === '\n' || char === '\r') continue
    add(char)
  }

  flush()
  return out
}

export async function rtfToPdf(
  file: File,
  params: LayoutParams,
  onProgress?: Progress,
): Promise<OutputFile> {
  onProgress?.(0, 1, 'Reading the document')
  const paragraphs = rtfToParagraphs(await file.text())
  if (!paragraphs.length) throw new EmptyDocumentError('RTF file')

  return paragraphsToPdf(paragraphs, file, params, onProgress)
}
