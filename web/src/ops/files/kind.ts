/** What a file is by its first bytes, whatever its name says. */

export type KindFamily =
  | 'image'
  | 'video'
  | 'audio'
  | 'pdf'
  | 'zip'
  | 'archive'
  | 'font'
  | 'program'
  | 'text'
  | 'data'
  | 'unknown'

export interface FileKindInfo {
  label: string
  family: KindFamily
  /** endings that fit it, the usual one first; none when any would do */
  endings: string[]
}

const kind = (label: string, family: KindFamily, ...endings: string[]): FileKindInfo => ({
  label,
  family,
  endings,
})

/** A dot stands for any byte: "RIFF....WEBP". */
const SIGNS: [offset: number, sign: string, FileKindInfo][] = [
  [0, '\xff\xd8\xff', kind('JPEG picture', 'image', 'jpg', 'jpeg', 'jfif', 'jpe')],
  [0, '\x89PNG\r\n\x1a\n', kind('PNG picture', 'image', 'png', 'apng')],
  [0, 'GIF8', kind('GIF picture', 'image', 'gif')],
  [0, 'RIFF....WEBP', kind('WebP picture', 'image', 'webp')],
  [0, 'II*\0', kind('TIFF picture', 'image', 'tif', 'tiff', 'dng', 'cr2', 'nef', 'arw')],
  [0, 'MM\0*', kind('TIFF picture', 'image', 'tif', 'tiff', 'nef')],
  [0, '\0\0\x01\0', kind('Windows icon', 'image', 'ico')],
  [0, '\0\0\x02\0', kind('Windows cursor', 'image', 'cur')],
  [0, '8BPS', kind('Photoshop picture', 'image', 'psd', 'psb')],
  [0, '\xff\x0a', kind('JPEG XL picture', 'image', 'jxl')],
  [0, '\0\0\0\x0cJXL ', kind('JPEG XL picture', 'image', 'jxl')],
  [0, '%PDF-', kind('PDF document', 'pdf', 'pdf', 'ai')],
  [0, '%!PS', kind('PostScript', 'data', 'ps', 'eps')],
  [0, 'RIFF....WAVE', kind('WAV sound', 'audio', 'wav')],
  [0, 'RIFF....AVI ', kind('AVI video', 'video', 'avi')],
  [0, 'FORM....AIFF', kind('AIFF sound', 'audio', 'aif', 'aiff')],
  [0, 'FORM....AIFC', kind('AIFF sound', 'audio', 'aif', 'aiff', 'aifc')],
  [0, 'fLaC', kind('FLAC sound', 'audio', 'flac')],
  [0, 'OggS', kind('Ogg sound or video', 'audio', 'ogg', 'oga', 'opus', 'ogv', 'spx')],
  // the version follows, or it is a text about tags
  [0, 'ID3\x02', kind('MP3 sound', 'audio', 'mp3')],
  [0, 'ID3\x03', kind('MP3 sound', 'audio', 'mp3')],
  [0, 'ID3\x04', kind('MP3 sound', 'audio', 'mp3')],
  [0, 'MThd', kind('MIDI music', 'data', 'mid', 'midi')],
  [0, '#!AMR', kind('AMR sound', 'data', 'amr')],
  [0, 'FLV\x01', kind('Flash video', 'data', 'flv')],
  [0, '\x30\x26\xb2\x75\x8e\x66\xcf\x11', kind('Windows Media', 'data', 'wmv', 'wma', 'asf')],
  [0, '\0\0\x01\xba', kind('MPEG video', 'data', 'mpg', 'mpeg', 'vob')],
  [0, 'PK\x03\x04', kind('ZIP archive', 'zip', 'zip')],
  [0, 'PK\x05\x06', kind('Empty ZIP archive', 'zip', 'zip')],
  [0, 'Rar!\x1a\x07', kind('RAR archive', 'archive', 'rar')],
  [0, '7z\xbc\xaf\x27\x1c', kind('7-Zip archive', 'archive', '7z')],
  [0, '\x1f\x8b', kind('Gzip archive', 'archive', 'gz', 'tgz', 'svgz')],
  [0, 'BZh', kind('Bzip2 archive', 'archive', 'bz2', 'tbz2')],
  [0, '\xfd7zXZ\0', kind('XZ archive', 'archive', 'xz', 'txz')],
  [0, '\x28\xb5\x2f\xfd', kind('Zstandard archive', 'archive', 'zst')],
  [0, 'MSCF\0', kind('Cabinet archive', 'archive', 'cab')],
  [257, 'ustar', kind('TAR archive', 'archive', 'tar')],
  [0, '\0\x01\0\0', kind('TrueType font', 'font', 'ttf')],
  [0, 'true\0', kind('TrueType font', 'font', 'ttf')],
  [0, 'OTTO\0', kind('OpenType font', 'font', 'otf')],
  [0, 'ttcf', kind('Font collection', 'font', 'ttc', 'otc')],
  [0, 'wOFF', kind('WOFF font', 'font', 'woff')],
  [0, 'wOF2', kind('WOFF2 font', 'font', 'woff2')],
  [0, '\x7fELF', kind('Linux program', 'program', '')],
  [0, '\xcf\xfa\xed\xfe', kind('Mac program', 'program', '')],
  [0, '\xca\xfe\xba\xbe', kind('Java class or Mac program', 'program', 'class', '')],
  [0, '\0asm', kind('WebAssembly program', 'program', 'wasm')],
  [0, 'dex\n', kind('Android program', 'program', 'dex')],
  [
    0,
    '\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1',
    kind('Old Office document', 'data', 'doc', 'xls', 'ppt', 'msi', 'msg'),
  ],
  [0, '{\\rtf', kind('Rich text', 'data', 'rtf')],
  [0, 'SQLite format 3\0', kind('SQLite database', 'data', 'db', 'sqlite', 'sqlite3')],
  [0, 'KLYRO1', kind('File locked by Klyro', 'data', 'klyro')],
  [0, '-----BEGIN ', kind('Key or certificate', 'text', 'pem', 'crt', 'key', 'cer', 'pub')],
]

/** Boxes of the MP4 family, told by the four letters after "ftyp". */
const BRANDS: [RegExp, FileKindInfo][] = [
  [/^(?:heic|heix|hevc|heim|heis|mif1|msf1)/, kind('HEIC picture', 'image', 'heic', 'heif')],
  [/^(?:avif|avis)/, kind('AVIF picture', 'image', 'avif')],
  [/^M4A/, kind('M4A sound', 'audio', 'm4a')],
  [/^M4B/, kind('Audio book', 'audio', 'm4b', 'm4a')],
  [/^qt/, kind('QuickTime video', 'video', 'mov', 'qt')],
  [/^3g/, kind('Phone video', 'video', '3gp', '3g2')],
  [/^crx/, kind('Canon raw picture', 'data', 'cr3')],
  [/^/, kind('MP4 video', 'video', 'mp4', 'm4v', 'mov', 'm4a')],
]

const at = (bytes: Uint8Array, offset: number, sign: string) =>
  bytes.length >= offset + sign.length &&
  Array.from(sign).every((c, i) => c === '.' || bytes[offset + i] === c.charCodeAt(0))

const letters = (bytes: Uint8Array, from: number, to: number) =>
  String.fromCharCode(...bytes.subarray(from, to))

/** Told by the start alone. A ZIP can still turn out to be a document. */
export function kindOfBytes(bytes: Uint8Array): FileKindInfo | undefined {
  // a few bytes may stand before a PDF begins
  if (letters(bytes, 0, 1024).includes('%PDF-')) return kind('PDF document', 'pdf', 'pdf', 'ai')
  if (at(bytes, 4, 'ftyp')) {
    const brand = letters(bytes, 8, 12)
    return BRANDS.find(([test]) => test.test(brand))![1]
  }
  if (at(bytes, 4, 'moov') || at(bytes, 4, 'mdat') || at(bytes, 4, 'wide'))
    return kind('QuickTime video', 'video', 'mov', 'mp4')
  if (at(bytes, 0, '\x1a\x45\xdf\xa3')) {
    return letters(bytes, 0, 64).includes('webm')
      ? kind('WebM video or sound', 'video', 'webm', 'weba')
      : kind('Matroska video', 'video', 'mkv', 'mka')
  }
  const found = SIGNS.find(([offset, sign]) => at(bytes, offset, sign))
  if (found) return found[2]
  // two letters are too few to go by, so what has to follow them is looked at too
  if (at(bytes, 0, 'BM') && bytes.length > 26 && bytes[14] >= 12 && !bytes[15])
    return kind('BMP picture', 'image', 'bmp', 'dib')
  if (at(bytes, 0, 'MZ') && bytes.length > 64) {
    const head = bytes[60] | (bytes[61] << 8)
    if (at(bytes, head, 'PE\0\0') || head > bytes.length)
      return kind('Windows program', 'program', 'exe', 'dll', 'sys', 'scr', 'ocx')
  }
  // MPEG sound without a tag in front: eleven bits set, then a layer and a rate that exist
  if (bytes.length > 3 && bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0) {
    const layer = (bytes[1] >> 1) & 3
    if ((bytes[1] & 0xf6) === 0xf0) return kind('AAC sound', 'audio', 'aac')
    // layer 3 is the MP3 one; 0xff 0xfe, with a layer nobody uses, is how UTF-16 begins
    if (layer && layer < 3 && (bytes[2] >> 4) % 15 && ((bytes[2] >> 2) & 3) < 3)
      return kind('MP3 sound', 'audio', 'mp3', 'mp2')
  }
  return undefined
}

/** What a ZIP really is, from the names inside of it. */
export function kindOfZip(names: string[], mimetype?: string): FileKindInfo {
  const has = (test: RegExp) => names.some((name) => test.test(name))
  if (mimetype?.startsWith('application/epub')) return kind('EPUB book', 'zip', 'epub')
  if (mimetype?.includes('opendocument.text')) return kind('OpenDocument text', 'zip', 'odt', 'ott')
  if (mimetype?.includes('opendocument.spreadsheet'))
    return kind('OpenDocument spreadsheet', 'zip', 'ods', 'ots')
  if (mimetype?.includes('opendocument.presentation'))
    return kind('OpenDocument slides', 'zip', 'odp', 'otp')
  if (has(/^\[Content_Types\]\.xml$/)) {
    if (has(/^word\//)) return kind('Word document', 'zip', 'docx', 'docm', 'dotx')
    if (has(/^xl\//)) return kind('Excel workbook', 'zip', 'xlsx', 'xlsm', 'xltx', 'xlsb')
    if (has(/^ppt\//)) return kind('PowerPoint slides', 'zip', 'pptx', 'pptm', 'potx', 'ppsx')
  }
  if (has(/^AndroidManifest\.xml$/)) return kind('Android app', 'zip', 'apk')
  if (has(/^META-INF\/MANIFEST\.MF$/)) return kind('Java archive', 'zip', 'jar', 'war')
  if (has(/^Payload\/[^/]+\.app\//)) return kind('iPhone app', 'zip', 'ipa')
  return kind('ZIP archive', 'zip', 'zip')
}

export interface TextFacts {
  encoding: string
  /** nothing when it is one line, or the start only */
  endings?: string
  start: string
  /** all of what was given */
  text: string
}

/** Nothing when these bytes are no text. */
export function readAsText(bytes: Uint8Array, whole: boolean): TextFacts | undefined {
  if (!bytes.length) return undefined
  let encoding = 'UTF-8'
  let from = 0
  if (at(bytes, 0, '\xef\xbb\xbf')) [encoding, from] = ['UTF-8 with a mark at the start', 3]
  else if (at(bytes, 0, '\xff\xfe')) [encoding, from] = ['UTF-16, as Windows writes it', 2]
  else if (at(bytes, 0, '\xfe\xff')) [encoding, from] = ['UTF-16, big end first', 2]
  let text: string
  if (encoding.startsWith('UTF-16')) {
    const even = bytes.subarray(from, bytes.length - ((bytes.length - from) % 2))
    text = new TextDecoder(encoding.includes('big') ? 'utf-16be' : 'utf-16le').decode(even)
  } else {
    // a zero is in nearly every file that is not text, and in none that is
    if (bytes.includes(0)) return undefined
    try {
      // cut in the middle of a letter, the last few bytes say nothing
      text = new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(from), {
        stream: !whole,
      })
      if (encoding === 'UTF-8' && !/[^\0-\x7f]/.test(text)) encoding = 'Plain ASCII'
    } catch {
      text = new TextDecoder('windows-1252').decode(bytes)
      encoding = 'An older one, probably Windows-1252'
    }
  }
  const odd = Array.from(text.slice(0, 4000)).filter((c) => c < ' ' && !'\t\n\r\f\x1b'.includes(c))
  if (odd.length > 2) return undefined
  const windows = text.includes('\r\n')
  const plain = /(?:^|[^\r])\n/.test(text)
  const old = /\r(?!\n)/.test(text)
  const endings =
    Number(windows) + Number(plain) + Number(old) > 1
      ? 'Mixed'
      : windows
        ? 'Windows (CR LF)'
        : plain
          ? 'Linux and Mac (LF)'
          : old
            ? 'Old Mac (CR)'
            : undefined
  return { encoding, endings, start: text.slice(0, 4000), text }
}

const TEXT_KINDS: [RegExp, FileKindInfo][] = [
  [
    /^\s*(?:<\?xml[^>]*>\s*)?(?:<!--[\s\S]*?-->\s*|<!DOCTYPE svg[^>]*>\s*)*<svg[\s>]/i,
    kind('SVG picture', 'text', 'svg'),
  ],
  [
    /^\s*(?:<!--[\s\S]*?-->\s*)*(?:<!DOCTYPE html|<html[\s>])/i,
    kind('Web page', 'text', 'html', 'htm', 'xhtml'),
  ],
  [/^\s*<\?xml/i, kind('XML', 'text')],
  [/^#!/, kind('Script', 'text')],
  [/^BEGIN:VCARD/i, kind('Contact card', 'text', 'vcf')],
  [/^BEGIN:VCALENDAR/i, kind('Calendar', 'text', 'ics', 'ical')],
]

export function kindOfText({ start, text }: TextFacts, whole: boolean): FileKindInfo {
  const found = TEXT_KINDS.find(([test]) => test.test(start))
  if (found) return found[1]
  if (whole && /^\s*[[{]/.test(start)) {
    try {
      JSON.parse(text)
      return kind('JSON', 'text', 'json', 'geojson', 'webmanifest', 'map', 'ipynb')
    } catch {
      // looks like it and is not
    }
  }
  return kind('Text', 'text')
}

export const endingOf = (name: string): string =>
  /\.([^./\\]+)$/.exec(name)?.[1].toLowerCase() ?? ''

/** Endings that stand for one kind of file and no other. */
const KNOWN = new Set([
  ...SIGNS.flatMap(([, , { family, endings }]) => (family === 'text' ? [] : endings)),
  ...BRANDS.flatMap(([, { endings }]) => endings),
  ...'webm mkv bmp exe dll docx xlsx pptx odt ods odp epub apk jar'.split(' '),
])
/** Some of them are written as text at times. */
const ALSO_TEXT = new Set(['ai', 'ps', 'eps', 'rtf', 'db'])

/** Whether the ending says something else than the bytes. Text can have any. */
export function wrongEnding(name: string, info: FileKindInfo): string | undefined {
  const ending = endingOf(name)
  if (info.endings.includes(ending)) return undefined
  const should = info.endings.find(Boolean)
  if (!ending) {
    return should ? `The name has no ending. Files like this end in .${should}.` : undefined
  }
  // hundreds of programs pack their files as a ZIP under an ending of their own
  if (!KNOWN.has(ending)) return undefined
  if (info.family === 'text' && !should) {
    return ALSO_TEXT.has(ending)
      ? undefined
      : `The name ends in .${ending}, but there is only text in it.`
  }
  return should
    ? `The name ends in .${ending}, but this is a file that ends in .${should}.`
    : undefined
}
