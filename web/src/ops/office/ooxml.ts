/**
 * The bare minimum of Office Open XML needed to write a .docx or .xlsx and to
 * read a workbook back. Both formats are zip archives of XML parts, so jszip
 * plus a small scanner is enough; no Office runtime, no upload, and no extra
 * dependency beyond the zip library the download panel already uses.
 */

export type ZipEntries = Record<string, string | Uint8Array>

export async function zipParts(entries: ZipEntries): Promise<Uint8Array> {
  const { default: JSZip } = await import('jszip')
  const zip = new JSZip()
  for (const [path, body] of Object.entries(entries)) zip.file(path, body)
  return zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' })
}

/**
 * Opens a zip-based file. The zip library's own error points at its website
 * and talks about a "central directory", neither of which helps anyone
 * holding a damaged .docx.
 */
export async function openZip(file: File) {
  const { default: JSZip } = await import('jszip')
  try {
    return await JSZip.loadAsync(await file.arrayBuffer())
  } catch {
    throw new Error(
      `${file.name} could not be opened. It may be damaged, only partly downloaded, or not the kind of file its name says.`,
    )
  }
}

export async function unzipParts(
  file: File,
  /** which entries to read; Office only ever needs its XML parts */
  pattern = /\.(xml|rels)$/,
): Promise<Map<string, string>> {
  const zip = await openZip(file)
  const parts = new Map<string, string>()
  await Promise.all(
    Object.values(zip.files)
      .filter((entry) => !entry.dir && pattern.test(entry.name))
      .map(async (entry) => {
        parts.set(entry.name, await entry.async('string'))
      }),
  )
  return parts
}

export function escapeXml(value: string): string {
  return (
    value
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&apos;')
      // XML 1.0 forbids most control characters outright
      // oxlint-disable-next-line no-control-regex -- XML does not allow these
      .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, '')
  )
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }

export function unescapeXml(value: string): string {
  return value.replace(/&(#x?[0-9a-fA-F]+|amp|lt|gt|quot|apos);/g, (whole, name: string) => {
    if (name.startsWith('#x') || name.startsWith('#X')) {
      return String.fromCodePoint(Number.parseInt(name.slice(2), 16))
    }
    if (name.startsWith('#')) return String.fromCodePoint(Number.parseInt(name.slice(1), 10))
    return ENTITIES[name] ?? whole
  })
}

export interface XmlElement {
  attrs: Record<string, string>
  /** everything between the open and close tag; empty for a self-closing tag */
  inner: string
}

const ATTR = /([\w:.-]+)\s*=\s*"([^"]*)"/g

function readAttrs(raw: string): Record<string, string> {
  const attrs: Record<string, string> = {}
  ATTR.lastIndex = 0
  let match: RegExpExecArray | null
  while ((match = ATTR.exec(raw))) attrs[match[1]] = unescapeXml(match[2])
  return attrs
}

/**
 * Walk every `<name ...>` element at any depth. Office parts are machine
 * written and never nest an element inside another of the same name, which is
 * what makes this cheap scan safe here.
 */
export function elements(xml: string, name: string): XmlElement[] {
  const open = new RegExp(`<${name}(\\s[^>]*?)?(/?)>`, 'g')
  const found: XmlElement[] = []
  let match: RegExpExecArray | null

  while ((match = open.exec(xml))) {
    const attrs = readAttrs(match[1] ?? '')
    if (match[2] === '/') {
      found.push({ attrs, inner: '' })
      continue
    }
    const from = match.index + match[0].length
    const to = xml.indexOf(`</${name}>`, from)
    if (to === -1) break
    found.push({ attrs, inner: xml.slice(from, to) })
    open.lastIndex = to
  }
  return found
}

/**
 * Concatenated text of every run inside a fragment.
 *
 * The tag differs by format even though the job does not: a workbook spells it
 * `<t>`, a Word document `<w:t>`, OpenDocument `<text:span>`.
 */
export function textRuns(xml: string, tag = 't'): string {
  return elements(xml, tag)
    .map((el) => unescapeXml(el.inner))
    .join('')
}

/**
 * The readable text of a fragment, tags removed.
 *
 * OpenDocument mixes bare text with `<text:span>` wrappers inside one
 * paragraph, so collecting named runs the way `textRuns` does would quietly
 * drop half a sentence. Spaces, tabs and line breaks are elements there too,
 * and become the characters they stand for.
 */
export function plainText(xml: string): string {
  return unescapeXml(
    xml
      .replace(/<text:s\/>/g, ' ')
      .replace(/<text:s\s[^>]*\/>/g, ' ')
      .replace(/<text:tab\/>/g, ' ')
      .replace(/<text:line-break\/>/g, ' ')
      .replace(/<[^>]*>/g, ''),
  )
}

/**
 * Text boxes and notes stand inside the paragraph they hang on, and hold
 * paragraphs of their own. This puts them after it, so that each paragraph is
 * whole again; what is in `drop` goes for good.
 */
export function liftOut(
  xml: string,
  { after, drop, paragraph }: { after: string[]; drop: string[]; paragraph: string[] },
): string {
  const names = [...after, ...drop, ...paragraph].join('|')
  const tags = new RegExp(`<(/?)(${names})(?=[\\s/>])[^>]*?(/?)>`, 'g')
  const frames = [{ name: '', text: '', later: '' }]
  let from = 0
  for (const match of xml.matchAll(tags)) {
    const [whole, closes, name, empty] = match
    const top = frames.at(-1)!
    top.text += xml.slice(from, match.index)
    from = match.index + whole.length
    if (paragraph.includes(name)) {
      top.text += whole
      if (closes || empty) {
        top.text += top.later
        top.later = ''
      }
    } else if (empty) continue
    else if (!closes) frames.push({ name, text: '', later: '' })
    else if (top.name === name) {
      frames.pop()
      if (after.includes(name)) frames.at(-1)!.later += top.text + top.later
    }
  }
  while (frames.length > 1) {
    const { name, text, later } = frames.pop()!
    if (after.includes(name)) frames.at(-1)!.later += text + later
  }
  return frames[0].text + xml.slice(from) + frames[0].later
}

export const XML_HEADER = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
