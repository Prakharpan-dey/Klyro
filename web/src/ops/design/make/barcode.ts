/** Barcodes: from what is typed to where the bars are. */

export type BarcodeKind = 'ean13' | 'ean8' | 'upca' | 'code128' | 'code39' | 'itf14'

export const BARCODES: { value: BarcodeKind; label: string; about: string; example: string }[] = [
  {
    value: 'ean13',
    label: 'EAN-13',
    about: 'Goods in shops nearly everywhere, and books. 12 digits, and the 13th is worked out.',
    example: '890123456789',
  },
  {
    value: 'ean8',
    label: 'EAN-8',
    about: 'Small packs. 7 digits, and the 8th is worked out.',
    example: '9638507',
  },
  {
    value: 'upca',
    label: 'UPC-A',
    about: 'Goods in the United States and Canada. 11 digits, and the 12th is worked out.',
    example: '03600029145',
  },
  {
    value: 'code128',
    label: 'Code 128',
    about: 'Any letters, digits and signs of an English keyboard. Parcels, stock and tickets.',
    example: 'KLYRO-2026',
  },
  {
    value: 'code39',
    label: 'Code 39',
    about: 'Capitals, digits and - . $ / + % and space. Older, wider, and read by everything.',
    example: 'ITEM 42',
  },
  {
    value: 'itf14',
    label: 'ITF-14',
    about: 'Boxes that hold goods. 13 digits, and the 14th is worked out.',
    example: '1890123456789',
  },
]

export interface Barcode {
  kind: BarcodeKind
  /** 1 for a bar and 0 for a gap, one sign for the thinnest line */
  bars: string
  /** what it holds, with its check digit */
  text: string
  /** empty lines a scanner needs before and after, in thinnest lines */
  quiet: [left: number, right: number]
  /** bars that reach down between the digits, by where they start and end */
  guards: [number, number][]
  /** width of the thinnest line at its usual size, in millimetres */
  thin: number
  /** height of the bars at that size */
  high: number
}

/** From the right, every other digit counts three times; what is missing to the next ten is the check. */
export function checkDigit(digits: string): number {
  let sum = 0
  for (let i = 0; i < digits.length; i++)
    sum += Number(digits[digits.length - 1 - i]) * (i % 2 ? 1 : 3)
  return (10 - (sum % 10)) % 10
}

/** Adds the check digit, or makes sure that the one given is right. */
function withCheck(text: string, length: number, name: string): string {
  const digits = text.replace(/[\s-]/g, '')
  if (!/^\d+$/.test(digits)) throw new Error(`${name} holds only digits`)
  if (digits.length === length - 1) return digits + checkDigit(digits)
  if (digits.length !== length) {
    throw new Error(
      `${name} needs ${length - 1} digits, or ${length} with the check digit. There are ${digits.length}`,
    )
  }
  const right = checkDigit(digits.slice(0, -1))
  if (Number(digits.at(-1)) !== right) {
    throw new Error(
      `The last digit should be ${right}, not ${digits.at(-1)}. One of the digits may be wrong`,
    )
  }
  return digits
}

const L = [
  '0001101',
  '0011001',
  '0010011',
  '0111101',
  '0100011',
  '0110001',
  '0101111',
  '0111011',
  '0110111',
  '0001011',
]
const R = L.map((code) => code.replace(/./g, (bit) => (bit === '1' ? '0' : '1')))
const G = R.map((code) => [...code].reverse().join(''))
/** Which of the first six are written the other way says what the first digit is. */
const FIRST = [
  'LLLLLL',
  'LLGLGG',
  'LLGGLG',
  'LLGGGL',
  'LGLLGG',
  'LGGLLG',
  'LGGGLL',
  'LGLGLG',
  'LGLGGL',
  'LGGLGL',
]

function eanBars(text: string): string {
  const half = text.length === 13 ? 6 : 4
  const body = text.length === 13 ? text.slice(1) : text
  const sides = text.length === 13 ? FIRST[Number(text[0])] : 'LLLL'
  const left = [...body.slice(0, half)]
    .map((d, i) => (sides[i] === 'G' ? G : L)[Number(d)])
    .join('')
  const right = [...body.slice(half)].map((d) => R[Number(d)]).join('')
  return `101${left}01010${right}101`
}

const C39 = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ-. $/+%*'
/** Nine lines to a sign, w for the three wide ones, in the order of the signs above. */
const C39_LINES =
  'nnnwwnwnn wnnwnnnnw nnwwnnnnw wnwwnnnnn nnnwwnnnw wnnwwnnnn nnwwwnnnn nnnwnnwnw wnnwnnwnn nnwwnnwnn wnnnnwnnw nnwnnwnnw wnwnnwnnn nnnnwwnnw wnnnwwnnn nnwnwwnnn nnnnnwwnw wnnnnwwnn nnwnnwwnn nnnnwwwnn wnnnnnnww nnwnnnnww wnwnnnnwn nnnnwnnww wnnnwnnwn nnwnwnnwn nnnnnnwww wnnnnnwwn nnwnnnwwn nnnnwnwwn wwnnnnnnw nwwnnnnnw wwwnnnnnn nwnnwnnnw wwnnwnnnn nwwnwnnnn nwnnnnwnw wwnnnnwnn nwwnnnwnn nwnwnwnnn nwnwnnnwn nwnnnwnwn nnnwnwnwn nwnnwnwnn'.split(
    ' ',
  )

/** Widths of the six lines of each Code 128 sign, from 0 to 105, and the stop. */
const C128 =
  '212222 222122 222221 121223 121322 131222 122213 122312 132212 221213 221312 231212 112232 122132 122231 113222 123122 123221 223211 221132 221231 213212 223112 312131 311222 321122 321221 312212 322112 322211 212123 212321 232121 111323 131123 131321 112313 132113 132311 211313 231113 231311 112133 112331 132131 113123 113321 133121 313121 211331 231131 213113 213311 213131 311123 311321 331121 312113 312311 332111 314111 221411 431111 111224 111422 121124 121421 141122 141221 112214 112412 122114 122411 142112 142211 241211 221114 413111 241112 134111 111242 121142 121241 114212 124112 124211 411212 421112 421211 212141 214121 412121 111143 111341 131141 114113 114311 411113 411311 113141 114131 311141 411131 211412 211214 211232'.split(
    ' ',
  )
const C128_STOP = '2331112'

/** Lines of these widths, starting with a bar. */
const lines = (widths: string) =>
  [...widths].map((w, i) => (i % 2 ? '0' : '1').repeat(Number(w))).join('')

/** The signs of Code 128, with pairs of digits put into one where that is shorter. */
export function code128Values(text: string): number[] {
  if (!text) throw new Error('Type what the barcode should hold')
  const wrong = [...text].find((sign) => sign.codePointAt(0)! > 127)
  if (wrong)
    throw new Error(
      `Code 128 has no sign for ${wrong}. It holds the letters, digits and signs of an English keyboard`,
    )
  const values: number[] = []
  let set = ''
  const enter = (next: 'A' | 'B' | 'C') => {
    if (set === next) return
    values.push(set ? { A: 101, B: 100, C: 99 }[next] : { A: 103, B: 104, C: 105 }[next])
    set = next
  }
  for (let i = 0; i < text.length;) {
    const digits = /^\d*/.exec(text.slice(i))![0].length
    const ends = i + digits === text.length
    // changing over costs a sign, which four digits at an end or six in the middle win back
    const pays =
      set === 'C'
        ? digits >= 2
        : digits >= (i === 0 || ends ? 4 : 6) || (digits === 2 && text.length === 2)
    if (pays) {
      // an odd one goes before the pairs, unless they have begun
      if (digits % 2 && set !== 'C') {
        if (!set) enter('B')
        values.push(text.charCodeAt(i) - 32)
        i++
        continue
      }
      enter('C')
      values.push(Number(text.slice(i, i + 2)))
      i += 2
      continue
    }
    const code = text.charCodeAt(i)
    // line breaks and tabs are only in A, small letters only in B
    if (code < 32) enter('A')
    else if (code >= 96 || set === 'C' || !set)
      // oxlint-disable-next-line no-control-regex -- line breaks and the like
      enter(code < 96 && /^[^`-\x7f]*[\0-\x1f]/.test(text.slice(i)) ? 'A' : 'B')
    values.push(set === 'A' && code < 32 ? code + 64 : code - 32)
    i++
  }
  const sum = values.reduce((total, value, i) => total + value * Math.max(1, i), 0)
  return [...values, sum % 103]
}

export function makeBarcode(kind: BarcodeKind, given: string): Barcode {
  const text = given.trim()
  if (kind === 'ean13' || kind === 'upca') {
    const upc = kind === 'upca'
    const digits = withCheck(text, upc ? 12 : 13, upc ? 'UPC-A' : 'EAN-13')
    return {
      kind,
      text: digits,
      // UPC-A is EAN-13 with a 0 in front that nobody writes
      bars: eanBars(upc ? `0${digits}` : digits),
      quiet: upc ? [9, 9] : [11, 7],
      // the first and last digit of UPC-A stand outside, so their bars reach down too
      guards: upc
        ? [
            [0, 10],
            [45, 50],
            [85, 95],
          ]
        : [
            [0, 3],
            [45, 50],
            [92, 95],
          ],
      thin: 0.33,
      high: 22.85,
    }
  }
  if (kind === 'ean8') {
    const digits = withCheck(text, 8, 'EAN-8')
    return {
      kind,
      text: digits,
      bars: eanBars(digits),
      quiet: [7, 7],
      guards: [
        [0, 3],
        [31, 36],
        [64, 67],
      ],
      thin: 0.33,
      high: 18.23,
    }
  }
  if (kind === 'itf14') {
    const digits = withCheck(text, 14, 'ITF-14')
    const WIDE = [
      'nnwwn',
      'wnnnw',
      'nwnnw',
      'wwnnn',
      'nnwnw',
      'wnwnn',
      'nwwnn',
      'nnnww',
      'wnnwn',
      'nwnwn',
    ]
    // one digit is in the bars and the next one in the gaps between them
    const width = (sign: string) => (sign === 'w' ? '5' : '2')
    let widths = '2222'
    for (let i = 0; i < 14; i += 2) {
      const [a, b] = [WIDE[Number(digits[i])], WIDE[Number(digits[i + 1])]]
      for (let k = 0; k < 5; k++) widths += width(a[k]) + width(b[k])
    }
    // half the thinnest line is one here, so that wide ones are two and a half times as wide
    return {
      kind,
      text: digits,
      bars: lines(`${widths}522`),
      quiet: [20, 20],
      guards: [],
      thin: 0.508,
      high: 32,
    }
  }
  if (kind === 'code39') {
    const upper = text.toUpperCase()
    if (!upper) throw new Error('Type what the barcode should hold')
    const wrong = [...upper].find((sign) => sign === '*' || !C39.includes(sign))
    if (wrong)
      throw new Error(
        `Code 39 has no sign for ${wrong}. It holds A to Z, digits, spaces and - . $ / + %`,
      )
    const bars = [...`*${upper}*`]
      .map((sign) => lines(C39_LINES[C39.indexOf(sign)].replace(/n/g, '2').replace(/w/g, '5')))
      .join('00')
    return { kind, text: upper, bars, quiet: [20, 20], guards: [], thin: 0.125, high: 15 }
  }
  const values = code128Values(given)
  return {
    kind,
    text: given,
    bars: lines(values.map((value) => C128[value]).join('') + C128_STOP),
    quiet: [10, 10],
    guards: [],
    thin: 0.25,
    high: 15,
  }
}

export interface BarcodeLook {
  /** of the usual size, in percent */
  size: number
  /** height of the bars in millimetres; nothing for the usual one */
  high?: number
  words: boolean
  ink: string
  paper: string
}

/** Width of a letter in the typefaces that are asked for, in shares of its height. */
const WIDE = 0.62

/** What stands under the bars, in pieces of so many letters. */
function split({ kind, text }: Barcode, fits: number): string[] {
  const whole = kind === 'itf14' ? text.replace(/^(.)(..)(.{5})(.{5})(.)$/, '$1 $2 $3 $4 $5') : text
  // an SVG would make one space of two
  const shown = whole.replace(/ /g, '\u00a0')
  return shown.match(new RegExp(`.{1,${fits}}`, 'gsu')) ?? [shown]
}

const n = (value: number) => String(Number(value.toFixed(3)))
const escape = (text: string) =>
  text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    // oxlint-disable-next-line no-control-regex -- signs that cannot be drawn
    .replace(/[\0-\x1f\x7f]/g, ' ')

/** Drawn in millimetres, so that it prints at its true size. */
export function barcodeSvg(
  code: Barcode,
  look: BarcodeLook,
): { svg: string; width: number; height: number } {
  const scale = look.size / 100
  const thin = code.thin * scale
  const high = look.high ?? code.high * scale
  const [left, right] = code.quiet
  const shop = code.guards.length > 0
  const letter = look.words ? (shop ? 3.2 * scale : 3 * Math.max(0.8, scale)) : 0
  const top = shop ? 0 : 1
  const frame = code.kind === 'itf14' ? 4.8 * scale : 0
  // the empty border is counted from the inside of the frame
  const width = (left + code.bars.length + right) * thin + frame * 2
  const reach = shop && look.words ? 5 * thin : 0
  // long ones go on in more lines, as cut off they could not be typed in by hand
  const fits = Math.max(1, Math.floor((width * 0.96) / (letter * WIDE || 1)))
  const lines = shop || !look.words ? [] : split(code, fits)
  const words = look.words ? letter * 1.15 * Math.max(1, lines.length) : 0
  const height = top + frame * 2 + high + Math.max(reach, words) + (look.words || shop ? 0.6 : 1)
  const bars: string[] = []
  for (const { 0: run, index } of code.bars.matchAll(/1+/g)) {
    const down = reach && code.guards.some(([from, to]) => index >= from && index < to) ? reach : 0
    bars.push(
      `M${n(frame + (left + index) * thin)} ${n(top + frame)}h${n(run.length * thin)}v${n(high + down)}h-${n(run.length * thin)}z`,
    )
  }
  // the thick frame keeps a slanted beam from reading only a part of it
  const box = frame
    ? `<path d="M0 ${n(top)}H${n(width)}V${n(top + frame * 2 + high)}H0ZM${n(frame)} ${n(top + frame)}V${n(top + frame + high)}H${n(width - frame)}V${n(top + frame)}Z" fill-rule="evenodd"/>`
    : ''
  const line = top + frame * 2 + high + letter * 0.95
  const say = (text: string, from: number, to: number, row = 0) => {
    const middle = frame + ((from + to) / 2 + left) * thin
    const room = (to - from) * thin * 0.92
    const fit = shop && text.length > 1 ? ` textLength="${n(room)}"` : ''
    return `<text x="${n(middle)}" y="${n(line + row * letter * 1.15)}"${fit}>${escape(text)}</text>`
  }
  let texts = ''
  if (look.words) {
    const { text, kind } = code
    if (kind === 'ean13')
      texts = say(text[0], -9, -2) + say(text.slice(1, 7), 3, 45) + say(text.slice(7), 50, 92)
    else if (kind === 'ean8') texts = say(text.slice(0, 4), 3, 31) + say(text.slice(4), 36, 64)
    else if (kind === 'upca')
      texts =
        say(text[0], -8, -2) +
        say(text.slice(1, 6), 10, 45) +
        say(text.slice(6, 11), 50, 85) +
        say(text[11], 97, 103)
    else texts = lines.map((part, row) => say(part, 0, code.bars.length, row)).join('')
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${n(width)}mm" height="${n(height)}mm" viewBox="0 0 ${n(width)} ${n(height)}"><rect width="100%" height="100%" fill="${look.paper}"/><g fill="${look.ink}"><path shape-rendering="crispEdges" d="${bars.join('')}"/>${box}${texts ? `<g font-family="OCR-B,Consolas,Menlo,monospace" font-size="${n(letter)}" text-anchor="middle">${texts}</g>` : ''}</g></svg>\n`
  return { svg, width, height }
}
