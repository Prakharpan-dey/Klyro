/**
 * Turns the bytes of a text file into text.
 *
 * Most files are UTF-8. Excel's "Unicode Text" is UTF-16 with a byte-order
 * mark, and older Windows programs write Windows-1252 with nothing to say so:
 * those bytes are almost never valid UTF-8, which is how they are told apart.
 */

export type Encoding = 'utf-8' | 'utf-16le' | 'utf-16be' | 'windows-1252'

export interface DecodedText {
  /** without any byte-order mark */
  text: string
  encoding: Encoding
  /** the file starts with a byte-order mark */
  marked: boolean
  /** nothing in the file names its encoding, and it is not UTF-8 */
  guessed: boolean
}

function marked(bytes: Uint8Array): Encoding | undefined {
  if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) return 'utf-8'
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return 'utf-16le'
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return 'utf-16be'
}

/** `cut` means the bytes are only the start of a file and may stop inside a character. */
export function decodeText(bytes: Uint8Array, cut = false): DecodedText {
  // TextDecoder drops the mark that matches its encoding by itself
  const encoding = marked(bytes)
  if (encoding)
    return {
      text: new TextDecoder(encoding).decode(bytes, { stream: cut }),
      encoding,
      marked: true,
      guessed: false,
    }
  try {
    const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes, { stream: cut })
    return { text, encoding: 'utf-8', marked: false, guessed: false }
  } catch {
    const text = new TextDecoder('windows-1252').decode(bytes)
    return { text, encoding: 'windows-1252', marked: false, guessed: true }
  }
}
