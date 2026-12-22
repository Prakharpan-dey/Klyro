import { decodeText, type DecodedText } from './text'

/** What a preview reads of a file: enough for its first rows, quick at any size. */
const HEAD_BYTES = 256 * 1024

export interface Head extends DecodedText {
  /** the file goes on past what was read */
  partial: boolean
}

/** Files that are often dropped here by mistake and would read as nonsense. */
function refuse(bytes: Uint8Array) {
  const starts = (...first: number[]) => first.every((byte, i) => bytes[i] === byte)
  // xlsx is a zip; xls and old Office files are compound documents
  if (starts(0x50, 0x4b, 0x03, 0x04) || starts(0xd0, 0xcf, 0x11, 0xe0)) {
    throw new Error(
      'This is a workbook or another packed file, not text. Excel → CSV can open a workbook',
    )
  }
}

function decode(bytes: Uint8Array, cut: boolean): DecodedText {
  refuse(bytes)
  const decoded = decodeText(bytes, cut)
  if (decoded.text.includes('\0')) throw new Error('This is not a text file')
  return decoded
}

export async function readText(file: Blob): Promise<DecodedText> {
  return decode(new Uint8Array(await file.arrayBuffer()), false)
}

export async function readHead(file: Blob): Promise<Head> {
  const partial = file.size > HEAD_BYTES
  const bytes = new Uint8Array(await file.slice(0, HEAD_BYTES).arrayBuffer())
  return { ...decode(bytes, partial), partial }
}
