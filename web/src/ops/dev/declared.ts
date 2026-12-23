import { readText } from '../data/source'
import type { DecodedText } from '../data/text'

/**
 * The text of an XML or HTML file, read the way the file itself says. Without
 * that, or with a mark at the start that says it better, it is read like any
 * other text.
 */
export async function readDeclared(file: File): Promise<Pick<DecodedText, 'text' | 'note'>> {
  const head = new Uint8Array(await file.slice(0, 1024).arrayBuffer())
  const marked =
    (head[0] === 0xef && head[1] === 0xbb) ||
    (head[0] === 0xff && head[1] === 0xfe) ||
    head[0] === 0xfe
  const start = new TextDecoder('latin1').decode(head).replace(/<!--[\s\S]*?-->/g, '')
  const name = (/^\s*<\?xml[^>]*?\sencoding\s*=\s*["']([\w.:-]+)/i.exec(start) ??
    /<meta[^>]+charset\s*=\s*["']?([\w.:-]+)/i.exec(start))?.[1]
  if (marked || !name || /^(utf-?8|utf-?16|us-ascii)$/i.test(name)) return readText(file)
  // Accents that read properly as UTF-8 hardly ever do so by chance: this was
  // pasted, or saved again by a program that left the first line as it was
  const bytes = new Uint8Array(await file.arrayBuffer())
  if (!/^iso-2022/i.test(name)) {
    try {
      return { text: new TextDecoder('utf-8', { fatal: true }).decode(bytes) }
    } catch {
      // so it can be what it says
    }
  }
  try {
    return { text: new TextDecoder(name, { fatal: true }).decode(bytes) }
  } catch {
    const { text, note } = await readText(file)
    return {
      text,
      note: note ?? `The file says it is stored as ${name}, but does not read as that.`,
    }
  }
}
