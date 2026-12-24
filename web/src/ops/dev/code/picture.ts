import { colourCode, type CodeLanguage, type PieceKind } from './colour'

export interface CodeTheme {
  name: string
  dark: boolean
  /** behind the code */
  paper: string
  ink: string
  faint: string
  colours: Record<Exclude<PieceKind, 'plain'>, string>
}

export const THEMES: CodeTheme[] = [
  {
    name: 'Night',
    dark: true,
    paper: '#151a26',
    ink: '#dfe5f2',
    faint: '#7d879e',
    colours: {
      comment: '#8390ab',
      string: '#9fdc8f',
      number: '#f5b06f',
      keyword: '#c79bf5',
      name: '#74b8ff',
      type: '#f3d070',
      sign: '#a9b5cf',
    },
  },
  {
    name: 'Ink',
    dark: true,
    paper: '#1f1f1f',
    ink: '#ececec',
    faint: '#8a8a8a',
    colours: {
      comment: '#929292',
      string: '#e5c07b',
      number: '#e39a8d',
      keyword: '#7fc8d8',
      name: '#f0f0f0',
      type: '#a9d39e',
      sign: '#b8b8b8',
    },
  },
  {
    name: 'Paper',
    dark: false,
    paper: '#ffffff',
    ink: '#24292f',
    faint: '#7a828c',
    colours: {
      comment: '#5f6b7a',
      string: '#0b6b38',
      number: '#a04100',
      keyword: '#a3218e',
      name: '#1a5fb4',
      type: '#7a5200',
      sign: '#4b5563',
    },
  },
  {
    name: 'Sand',
    dark: false,
    paper: '#fbf4e4',
    ink: '#3b3a32',
    faint: '#877f6b',
    colours: {
      comment: '#756d59',
      string: '#4d6b00',
      number: '#a8480a',
      keyword: '#8a3ea8',
      name: '#1f6286',
      type: '#8a5a00',
      sign: '#5f594a',
    },
  },
]

export interface CodeLook {
  language: CodeLanguage
  theme: CodeTheme
  /** two colours, slanted; the same twice is a plain one; none leaves it see-through */
  back?: [string, string]
  /** pixels around the window */
  room: number
  size: number
  numbers: boolean
  /** of the first line */
  firstNumber: number
  bar: boolean
  title: string
  /** lines to point out, by their numbers */
  marked: Set<number>
}

/** Only fonts that nearly every system has one of, as a picture cannot bring its own. */
export const CODE_FONT = "Consolas, Menlo, 'DejaVu Sans Mono', 'Liberation Mono', monospace"

/** "3, 5-7" as numbers. Anything else in it is left out. */
export function readLines(text: string): Set<number> {
  const out = new Set<number>()
  for (const [, from, to] of text.matchAll(/(\d+)(?:\s*-\s*(\d+))?/g)) {
    const [a, b] = [Number(from), Number(to ?? from)]
    for (let i = Math.min(a, b); i <= Math.max(a, b) && out.size < 5000; i++) out.add(i)
  }
  return out
}

const n = (value: number) => String(Number(value.toFixed(2)))
const escape = (text: string) =>
  text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    // oxlint-disable-next-line no-control-regex -- an SVG may not hold these at all
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '\u00b7')

/** Longer lines are cut, as a picture that wide cannot be read. */
export const MOST_SIGNS = 400
/** Half an emoji and two signs that stand for nothing would break the picture. */
const tidy = (code: string) =>
  code
    .split(/\r\n?|\n/)
    .map((line) => (line.length > MOST_SIGNS ? `${line.slice(0, MOST_SIGNS)}…` : line))
    .join('\n')
    .replace(
      /[\ufffe\uffff]|[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g,
      '\ufffd',
    )

/** `measure` gives the width of a text in this size; fonts differ from device to device. */
export function codeSvg(
  code: string,
  look: CodeLook,
  measure: (text: string) => number,
): { svg: string; width: number; height: number; lines: number } {
  const { theme, size, room } = look
  const lines = colourCode(tidy(code).replace(/\s+$/, ''), look.language)
  const step = Math.round(size * 1.6)
  const pad = Math.round(size * 1.4)
  const last = look.firstNumber + lines.length - 1
  const gutter = look.numbers ? measure(String(last)) + size * 1.3 : 0
  const bar = look.bar || look.title ? Math.round(size * 2.6) : 0
  const title = look.title.trim()
  const titleRoom = title ? measure(title) + size * 11 : 0
  const inner = Math.max(
    size * 18,
    titleRoom - pad * 2,
    ...lines.map((line) => measure(line.map(({ text }) => text).join('')) + gutter),
  )
  const wide = Math.ceil(inner + pad * 2)
  const high = bar + pad * (bar ? 1.5 : 2) + lines.length * step
  const [width, height] = [wide + room * 2, Math.ceil(high + room * 2)]
  const round = Math.round(size * 0.7)
  const top = room + bar + (bar ? pad * 0.5 : pad)

  const parts: string[] = []
  if (look.back) {
    parts.push(
      `<linearGradient id="back" x2="1" y2="1"><stop stop-color="${look.back[0]}"/><stop offset="1" stop-color="${look.back[1]}"/></linearGradient><rect width="100%" height="100%" fill="url(#back)"/>`,
    )
  }
  if (room >= 16) {
    parts.push(
      `<filter id="shade" x="-20%" y="-20%" width="140%" height="150%"><feGaussianBlur stdDeviation="${n(Math.min(18, room / 3))}"/></filter><rect x="${room}" y="${room + Math.round(Math.min(12, room / 4))}" width="${wide}" height="${n(high)}" rx="${round}" fill="#000" fill-opacity=".35" filter="url(#shade)"/>`,
    )
  }
  parts.push(
    `<rect x="${room}" y="${room}" width="${wide}" height="${n(high)}" rx="${round}" fill="${theme.paper}"/>`,
  )
  if (look.bar) {
    ;['#ff5f57', '#febc2e', '#28c840'].forEach((colour, i) =>
      parts.push(
        `<circle cx="${n(room + pad + i * size * 1.35)}" cy="${n(room + bar / 2 + size * 0.15)}" r="${n(size * 0.42)}" fill="${colour}"/>`,
      ),
    )
  }
  if (title) {
    parts.push(
      `<text x="${n(room + wide / 2)}" y="${n(room + bar / 2 + size * 0.5)}" text-anchor="middle" fill="${theme.faint}">${escape(title)}</text>`,
    )
  }
  lines.forEach((line, i) => {
    const number = look.firstNumber + i
    const y = top + i * step
    if (look.marked.has(number)) {
      parts.push(
        `<rect x="${room}" y="${n(y)}" width="${wide}" height="${step}" fill="${theme.colours.keyword}" fill-opacity=".16"/>`,
      )
    }
    const base = n(y + step * 0.69)
    if (look.numbers) {
      parts.push(
        `<text x="${n(room + pad + gutter - size * 1.3)}" y="${base}" text-anchor="end" fill="${theme.faint}">${number}</text>`,
      )
    }
    let before = ''
    const spans = line.map(({ text, kind }) => {
      const at = room + pad + gutter + measure(before)
      before += text
      if (!text.trim()) return ''
      // each piece says where it starts, so a font of another width cannot push it away
      const lead = text.length - text.trimStart().length
      const x = lead ? at + measure(text.slice(0, lead)) : at
      const fill = kind === 'plain' ? '' : ` fill="${theme.colours[kind]}"`
      return `<tspan x="${n(x)}"${fill}>${escape(text.trimStart())}</tspan>`
    })
    if (spans.some(Boolean)) parts.push(`<text y="${base}">${spans.join('')}</text>`)
  })
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><g font-family="${CODE_FONT}" font-size="${size}" fill="${theme.ink}" xml:space="preserve">${parts.join('')}</g></svg>\n`
  return { svg, width, height, lines: lines.length }
}
