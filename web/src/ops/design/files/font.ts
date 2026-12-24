/** What a font file says about itself, read straight from its tables. */

export interface FontFacts {
  kind: string
  family: string
  style: string
  /** the rest of what it says, by name */
  names: { label: string; value: string }[]
  weight: number
  italic: boolean
  fixedWidth: boolean
  glyphs: number
  /** every sign it can show, in order */
  characters: number[]
  /** what its maker allows about putting it into documents */
  embedding: string
  features: string[]
  axes: { tag: string; low: number; usual: number; high: number }[]
  colour: boolean
  /** how many fonts there are in the file; this is the first */
  fonts: number
}

const NAMES: Record<number, string> = {
  0: 'Copyright',
  5: 'Version',
  7: 'Trademark',
  8: 'Made by',
  9: 'Designed by',
  10: 'About',
  11: 'Maker’s site',
  12: 'Designer’s site',
  13: 'Licence',
  14: 'Licence address',
}

const damaged = () => new Error('This font is damaged, or it is no font at all')

/** WOFF is the same tables, each packed on its own. */
async function unpack(bytes: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([bytes as Uint8Array<ArrayBuffer>])
    .stream()
    .pipeThrough(new DecompressionStream('deflate'))
  return new Uint8Array(await new Response(stream).arrayBuffer())
}

class Table {
  readonly bytes: Uint8Array
  readonly view: DataView
  constructor(bytes: Uint8Array) {
    this.bytes = bytes
    this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  }
  u8 = (at: number) => this.view.getUint8(at)
  u16 = (at: number) => this.view.getUint16(at)
  i16 = (at: number) => this.view.getInt16(at)
  u32 = (at: number) => this.view.getUint32(at)
  fixed = (at: number) => this.view.getInt32(at) / 65536
  tag = (at: number) => String.fromCharCode(...this.bytes.subarray(at, at + 4))
}

/** Only the tables that say something; a font's drawings can be many megabytes. */
const WANTED = new Set(['name', 'OS/2', 'head', 'maxp', 'cmap', 'post', 'fvar', 'GSUB'])

async function readTables(
  file: Table,
): Promise<{ tables: Map<string, Table>; all: Set<string>; kind: string; fonts: number }> {
  let base = 0
  let fonts = 1
  let start = file.tag(0)
  if (start === 'ttcf') {
    fonts = file.u32(8)
    base = file.u32(12)
    start = file.tag(base)
  }
  const tables = new Map<string, Table>()
  const all = new Set<string>()
  if (start === 'wOFF') {
    const count = file.u16(12)
    for (let i = 0; i < count; i++) {
      const at = 44 + i * 20
      const tag = file.tag(at)
      all.add(tag)
      if (!WANTED.has(tag)) continue
      const [from, packed, full] = [file.u32(at + 4), file.u32(at + 8), file.u32(at + 12)]
      const part = file.bytes.subarray(from, from + packed)
      if (full > 50_000_000) throw damaged()
      tables.set(tag, new Table(packed < full ? await unpack(part) : part))
    }
    return { tables, all, kind: 'WOFF', fonts }
  }
  if (!['\0\x01\0\0', 'OTTO', 'true', 'typ1'].includes(start)) throw damaged()
  const count = file.u16(base + 4)
  for (let i = 0; i < count; i++) {
    const at = base + 12 + i * 16
    const tag = file.tag(at)
    all.add(tag)
    if (WANTED.has(tag))
      tables.set(
        tag,
        new Table(file.bytes.subarray(file.u32(at + 8), file.u32(at + 8) + file.u32(at + 12))),
      )
  }
  return {
    tables,
    all,
    kind: fonts > 1 ? 'Collection' : start === 'OTTO' ? 'OpenType' : 'TrueType',
    fonts,
  }
}

function readNames(table: Table): Map<number, string> {
  const out = new Map<number, { text: string; rank: number }>()
  const [count, texts] = [table.u16(2), table.u16(4)]
  for (let i = 0; i < count; i++) {
    const at = 6 + i * 12
    const [platform, , language, id, length, from] = [0, 2, 4, 6, 8, 10].map((o) =>
      table.u16(at + o),
    )
    const bytes = table.bytes.subarray(texts + from, texts + from + length)
    // English for Windows first, then English for the Mac, then whatever there is
    const rank =
      platform === 3 && language === 0x409
        ? 3
        : platform === 1 && language === 0
          ? 2
          : platform === 1
            ? 0
            : 1
    if ((out.get(id)?.rank ?? -1) >= rank) continue
    const text =
      platform === 1
        ? new TextDecoder('macintosh').decode(bytes)
        : new TextDecoder('utf-16be').decode(bytes)
    if (text.trim()) out.set(id, { text: text.trim(), rank })
  }
  return new Map([...out].map(([id, { text }]) => [id, text]))
}

function readCharacters(table: Table): number[] {
  const found = new Set<number>()
  const count = table.u16(2)
  /** the fullest table a font has; others only repeat it */
  const parts = Array.from({ length: count }, (_, i) => {
    const at = 4 + i * 8
    return { platform: table.u16(at), encoding: table.u16(at + 2), from: table.u32(at + 4) }
  })
  const rank = ({ platform, encoding }: (typeof parts)[number]) =>
    platform === 3 && encoding === 10
      ? 4
      : platform === 0 && encoding !== 5
        ? 3
        : platform === 3 && encoding === 1
          ? 2
          : platform === 3
            ? 1
            : 0
  const best = parts.sort((a, b) => rank(b) - rank(a))[0]
  if (!best) return []
  const { from } = best
  const format = table.u16(from)
  if (format === 4) {
    const segments = table.u16(from + 6) / 2
    const ends = from + 14
    const starts = ends + segments * 2 + 2
    const deltas = starts + segments * 2
    const ranges = deltas + segments * 2
    for (let i = 0; i < segments; i++) {
      const [end, start, delta, range] = [ends, starts, deltas, ranges].map((o) =>
        table.u16(o + i * 2),
      )
      for (let code = start; code <= end && code < 0xffff; code++) {
        const at = ranges + i * 2 + range + (code - start) * 2
        const glyph = range ? (at + 1 < table.bytes.length ? table.u16(at) : 0) : code + delta
        if (glyph & 0xffff) found.add(code)
      }
    }
  } else if (format === 12 || format === 13) {
    const groups = table.u32(from + 12)
    for (let i = 0; i < groups; i++) {
      const at = from + 16 + i * 12
      const [start, end] = [table.u32(at), Math.min(0x10ffff, table.u32(at + 4))]
      for (let code = start; code <= end; code++) found.add(code)
    }
  } else if (format === 6) {
    const [first, many] = [table.u16(from + 6), table.u16(from + 8)]
    for (let i = 0; i < many; i++) if (table.u16(from + 10 + i * 2)) found.add(first + i)
  } else if (format === 0) {
    for (let i = 0; i < 256; i++) if (table.u8(from + 6 + i)) found.add(i)
  }
  // fonts of symbols keep theirs at a place of their own, where keys do not reach
  return [...found]
    .filter((code) => code >= 32 && !(code >= 0x7f && code < 0xa0))
    .sort((a, b) => a - b)
}

function embeddingOf(rights: number): string {
  if (rights & 2) return 'Not allowed without asking its maker'
  if (rights & 8) return 'Allowed, also in documents that can be edited'
  if (rights & 4) return 'Allowed in documents that are only read and printed'
  return 'Allowed'
}

export async function readFont(given: ArrayBuffer): Promise<FontFacts> {
  const file = new Table(new Uint8Array(given))
  if (file.bytes.length < 12) throw damaged()
  if (file.tag(0) === 'wOF2') {
    throw new Error(
      'WOFF2 is packed in a way that browsers do not open for a page, so only the preview works. The TTF or OTF tells more',
    )
  }
  try {
    const { tables, all, kind, fonts } = await readTables(file)
    const names = tables.has('name') ? readNames(tables.get('name')!) : new Map<number, string>()
    const os2 = tables.get('OS/2')
    const head = tables.get('head')
    const post = tables.get('post')
    const maxp = tables.get('maxp')
    if (!maxp && !os2 && !names.size) throw damaged()
    const fvar = tables.get('fvar')
    const axes: FontFacts['axes'] = []
    if (fvar) {
      const [from, count, size] = [fvar.u16(4), fvar.u16(8), fvar.u16(10)]
      for (let i = 0; i < count; i++) {
        const at = from + i * size
        axes.push({
          tag: fvar.tag(at),
          low: fvar.fixed(at + 4),
          usual: fvar.fixed(at + 8),
          high: fvar.fixed(at + 12),
        })
      }
    }
    const gsub = tables.get('GSUB')
    const features = new Set<string>()
    if (gsub) {
      const from = gsub.u16(6)
      for (let i = 0; i < gsub.u16(from); i++) features.add(gsub.tag(from + 2 + i * 6))
    }
    return {
      kind,
      fonts,
      family: names.get(16) ?? names.get(1) ?? 'No name',
      style: names.get(17) ?? names.get(2) ?? '',
      names: Object.entries(NAMES).flatMap(([id, label]) => {
        const value = names.get(Number(id))
        return value ? [{ label, value }] : []
      }),
      weight: os2?.u16(4) ?? 400,
      italic: Boolean((os2 && os2.u16(62) & 1) || (head && head.u16(44) & 2)),
      fixedWidth: Boolean(post?.u32(12)),
      glyphs: maxp?.u16(4) ?? 0,
      characters: tables.has('cmap') ? readCharacters(tables.get('cmap')!) : [],
      embedding: os2 ? embeddingOf(os2.u16(8)) : 'It does not say',
      features: [...features].sort(),
      axes,
      colour: ['COLR', 'SVG ', 'CBDT', 'sbix'].some((tag) => all.has(tag)),
    }
  } catch (err) {
    // reading past the end of a file that was cut short
    if (err instanceof RangeError || err instanceof TypeError) throw damaged()
    throw err
  }
}

/** Signs of these words that the font has not got. */
export function lacking({ characters }: Pick<FontFacts, 'characters'>, words: string): string[] {
  const has = new Set(characters)
  // Wingdings and its like keep their signs aside, and browsers show them for plain letters
  const aside =
    characters.length > 0 && characters.every((code) => code >= 0xf000 && code <= 0xf0ff)
  return [...new Set(words)].filter((sign) => {
    const code = sign.codePointAt(0)!
    // joiners and the like are never seen, so nobody misses them
    return (
      sign.trim() &&
      !/[\p{Cf}\p{Variation_Selector}]/u.test(sign) &&
      !has.has(code) &&
      !(aside && has.has(0xf000 + code))
    )
  })
}

/** Writing it covers, told by a few signs each needs. */
const SCRIPTS: [string, string][] = [
  ['Latin', 'AZaz'],
  ['Latin with accents', 'éñüçåø'],
  ['Eastern European', 'ąčęłőřş'],
  ['Vietnamese', 'ạảấầơư'],
  ['Greek', 'ΑΩαω'],
  ['Cyrillic', 'АЯая'],
  ['Hindi', 'अकमहिीु'],
  ['Bengali', 'অকম'],
  ['Gurmukhi', 'ਅਕਮ'],
  ['Gujarati', 'અકમ'],
  ['Tamil', 'அகம'],
  ['Telugu', 'అకమ'],
  ['Kannada', 'ಅಕಮ'],
  ['Malayalam', 'അകമ'],
  ['Arabic', 'ابتم'],
  ['Hebrew', 'אבת'],
  ['Thai', 'กขค'],
  ['Japanese', 'あアの'],
  ['Chinese', '的一是不'],
  ['Korean', '가나다'],
  ['Emoji', '😀🎉'],
]
export function scriptsOf(characters: number[]): string[] {
  const has = new Set(characters)
  return SCRIPTS.filter(([, signs]) =>
    [...signs].every((sign) => has.has(sign.codePointAt(0)!)),
  ).map(([name]) => name)
}

const WEIGHTS: Record<number, string> = {
  100: 'Thin',
  200: 'Extra light',
  300: 'Light',
  400: 'Regular',
  500: 'Medium',
  600: 'Semibold',
  700: 'Bold',
  800: 'Extra bold',
  900: 'Black',
}
export const weightName = (weight: number) =>
  WEIGHTS[Math.min(900, Math.max(100, Math.round(weight / 100) * 100))]
