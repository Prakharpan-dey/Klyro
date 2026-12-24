import { formatBytes, formatDuration, plural } from '@/lib/format'
import {
  kindOfBytes,
  kindOfText,
  kindOfZip,
  readAsText,
  wrongEnding,
  type FileKindInfo,
} from './kind'
import { readZip } from './zip'

export interface Detail {
  label: string
  value: string
  note?: string
}

export interface FileDetails {
  kind: FileKindInfo
  warning?: string
  /** something is odd about the inside, and what */
  problem?: string
  rows: Detail[]
  /** the first bytes, as they are */
  start: Uint8Array
}

/** Enough for every sign there is, and for a good look at a text. */
const HEAD = 64 * 1024
/** Texts up to here are read whole, to count their lines. */
const MOST_TEXT = 5 * 1024 * 1024

const megapixels = (w: number, h: number) => `${((w * h) / 1e6).toFixed(1)} megapixels`
const shape = (w: number, h: number) => {
  let [a, b] = [w, h]
  while (b) [a, b] = [b, a % b]
  const [x, y] = [w / a, h / a]
  return x < 30 && y < 30 ? `${x}:${y}` : undefined
}
const rate = (bits: number) =>
  bits >= 1e6 ? `${(bits / 1e6).toFixed(1)} Mbit/s` : `${Math.round(bits / 1000)} kbit/s`

async function picture(file: File): Promise<Detail[]> {
  const { decodeImage } = await import('../image/engine/raster')
  const { raster, width, height } = await decodeImage(file, 2000).then((made) => ({
    raster: made.raster,
    width: made.sourceWidth,
    height: made.sourceHeight,
  }))
  let clear = false
  for (let i = 3; i < raster.data.length && !clear; i += 4) clear = raster.data[i] < 255
  return [
    {
      label: 'Size',
      value: `${width} × ${height} px`,
      note: width * height >= 1e5 ? megapixels(width, height) : undefined,
    },
    ...(shape(width, height) ? [{ label: 'Shape', value: shape(width, height)! }] : []),
    { label: 'See-through', value: clear ? 'Yes, in places' : 'No' },
  ]
}

async function media(file: File): Promise<Detail[]> {
  const { ALL_FORMATS, BlobSource, Input } = await import('mediabunny')
  const input = new Input({ formats: ALL_FORMATS, source: new BlobSource(file) })
  try {
    const seconds = await input.computeDuration()
    const rows: Detail[] = [
      {
        label: 'Length',
        value: seconds < 10 ? `${seconds.toFixed(2)} seconds` : formatDuration(seconds),
        note: seconds > 0 ? `${rate((file.size * 8) / seconds)} on average` : undefined,
      },
    ]
    for (const track of await input.getTracks()) {
      if (track.isVideoTrack()) {
        const [w, h] = [track.displayWidth, track.displayHeight]
        const stats = await track.computePacketStats(200)
        rows.push({
          label: 'Picture',
          value: `${w} × ${h} px`,
          note: [
            track.codec?.toUpperCase() ?? 'a codec not known here',
            `${stats.averagePacketRate.toFixed(stats.averagePacketRate % 1 > 0.05 ? 2 : 0)} pictures a second`,
            track.rotation ? `turned by ${track.rotation}°` : '',
          ]
            .filter(Boolean)
            .join(' · '),
        })
      } else if (track.isAudioTrack()) {
        rows.push({
          label: 'Sound',
          value: `${track.sampleRate.toLocaleString('en')} Hz, ${
            track.numberOfChannels === 1
              ? 'mono'
              : track.numberOfChannels === 2
                ? 'stereo'
                : `${track.numberOfChannels} channels`
          }`,
          note: [
            track.codec?.toUpperCase() ?? 'a codec not known here',
            track.languageCode !== 'und' ? track.languageCode : '',
          ]
            .filter(Boolean)
            .join(' · '),
        })
      }
    }
    return rows
  } finally {
    input.dispose()
  }
}

async function document_(file: File): Promise<Detail[]> {
  const { loadPdf } = await import('../pdf/core/load')
  const pdf = await loadPdf(file)
  const [first] = pdf.getPages()
  const mm = (points: number) => Math.round((points / 72) * 25.4)
  const said = (label: string, value: string | undefined) => (value ? [{ label, value }] : [])
  return [
    { label: 'Pages', value: String(pdf.getPageCount()) },
    ...(first
      ? [{ label: 'First page', value: `${mm(first.getWidth())} × ${mm(first.getHeight())} mm` }]
      : []),
    ...said('Title', pdf.getTitle()),
    ...said('Author', pdf.getAuthor()),
    ...said('Made with', pdf.getCreator() ?? pdf.getProducer()),
  ]
}

async function font(file: File): Promise<Detail[]> {
  const { readFont, scriptsOf } = await import('../design/files/font')
  const facts = await readFont(await file.arrayBuffer())
  return [
    { label: 'Font', value: `${facts.family}${facts.style ? ` ${facts.style}` : ''}` },
    {
      label: 'Signs',
      value: facts.characters.length.toLocaleString('en'),
      note: scriptsOf(facts.characters).join(', ') || undefined,
    },
  ]
}

export async function fileDetails(file: File): Promise<FileDetails> {
  const start = new Uint8Array(await file.slice(0, HEAD).arrayBuffer())
  const whole = file.size <= HEAD
  const rows: Detail[] = []
  const done = (kind: FileKindInfo, problem?: string): FileDetails => ({
    kind,
    warning: wrongEnding(file.name, kind),
    problem,
    rows,
    start,
  })
  if (!file.size) return done({ label: 'Empty file', family: 'unknown', endings: [] })

  let kind = kindOfBytes(start)
  // new Office documents with a password are packed the way old ones were
  if (kind?.label === 'Old Office document' && /\.(?:doc|xls|ppt)[xm]$/i.test(file.name)) {
    return done(
      { label: 'Office document', family: 'data', endings: [] },
      'It is probably locked with a password: such files are packed in another way than open ones.',
    )
  }
  if (!kind) {
    const all = !whole && file.size <= MOST_TEXT && readAsText(start, false)
    const text = all
      ? readAsText(new Uint8Array(await file.arrayBuffer()), true)
      : readAsText(start, whole)
    const complete = whole || Boolean(all)
    if (!text) return done({ label: 'Not known here', family: 'unknown', endings: [] })
    kind = kindOfText(text, complete)
    rows.push({ label: 'Encoding', value: text.encoding })
    if (text.endings) rows.push({ label: 'Line ends', value: text.endings })
    if (complete) {
      const lines = text.text.split(/\r\n|\r|\n/)
      // the end of the last line begins no new one
      if (lines.length > 1 && !lines.at(-1)) lines.pop()
      rows.push({ label: 'Lines', value: lines.length.toLocaleString('en') })
    }
    return done(kind)
  }
  try {
    if (kind.family === 'image') rows.push(...(await picture(file)))
    else if (kind.family === 'video' || kind.family === 'audio') rows.push(...(await media(file)))
    else if (kind.family === 'pdf') rows.push(...(await document_(file)))
    else if (kind.family === 'font') rows.push(...(await font(file)))
    else if (kind.family === 'zip') {
      const { entries, totalSize } = await readZip(file)
      const files = entries.filter((entry) => !entry.dir)
      const mime =
        entries[0]?.name === 'mimetype' ? new TextDecoder().decode(start).slice(30, 200) : undefined
      kind = kindOfZip(
        entries.map(({ name }) => name),
        mime?.replace(/^mimetype/, ''),
      )
      rows.push({
        label: 'Holds',
        value: plural(files.length, 'file'),
        note: `${formatBytes(totalSize)} unpacked`,
      })
      if (files.some(({ encrypted }) => encrypted))
        rows.push({ label: 'Locked', value: 'With a password' })
    }
  } catch (err) {
    const said = err instanceof Error ? err.message : ''
    return done(
      kind,
      /password/i.test(said)
        ? 'It is locked with a password, so its inside was not read.'
        : 'Its inside could not be read. It may be damaged, or this browser does not know the format.',
    )
  }
  return done(kind)
}

/** The first bytes as people who look at them expect: numbers, then letters. */
export function hexLines(bytes: Uint8Array, count: number): string {
  const lines: string[] = []
  for (let i = 0; i < Math.min(bytes.length, count); i += 16) {
    const row = Array.from(bytes.subarray(i, Math.min(i + 16, count)))
    const hex = row.map((b) => b.toString(16).padStart(2, '0')).join(' ')
    const text = row.map((b) => (b > 31 && b < 127 ? String.fromCharCode(b) : '.')).join('')
    lines.push(`${hex.padEnd(47)}  ${text}`)
  }
  return lines.join('\n')
}
