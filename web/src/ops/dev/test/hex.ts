import { fromBytesText } from '../encode/bytes'

/** What a search looks for: text as it is stored, or bytes written in hex. */
export function searchBytes(query: string, as: 'text' | 'hex'): Uint8Array {
  if (!query) throw new Error('Type something to look for first')
  return as === 'text' ? new TextEncoder().encode(query) : fromBytesText(query, 'hex')
}

const STEP = 4 * 1024 * 1024

/** Where the bytes come next, reading a piece of the file at a time; -1 when nowhere. */
export async function findBytes(
  file: Blob,
  wanted: Uint8Array,
  from: number,
  signal?: AbortSignal,
): Promise<number> {
  const last = wanted.length - 1
  for (let at = from; at + last < file.size; at += STEP) {
    signal?.throwIfAborted()
    // a match can lie across two pieces, so each reads a little into the next
    const bytes = new Uint8Array(await file.slice(at, at + STEP + last).arrayBuffer())
    for (let i = bytes.indexOf(wanted[0]); i >= 0; i = bytes.indexOf(wanted[0], i + 1)) {
      if (i + last >= bytes.length || i >= STEP) break
      let j = 1
      while (j <= last && bytes[i + j] === wanted[j]) j++
      if (j > last) return at + i
    }
  }
  return -1
}

/** 1024, 0x400 or 400h. */
export function readOffset(text: string): number {
  const given = text.trim().toLowerCase()
  const hex = /^(?:0x([\da-f]+)|([\da-f]+)h)$/.exec(given)
  if (hex) return parseInt(hex[1] ?? hex[2], 16)
  if (/^\d+$/.test(given)) return Number(given)
  throw new Error('Type a place such as 1024 or 0x400')
}

export interface ByteValue {
  name: string
  value: string
}

/** The bytes from one place on, as every common kind of number. */
export function valuesAt(bytes: Uint8Array, little: boolean): ByteValue[] {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const { byteLength: left } = view
  const out: ByteValue[] = []
  const add = (name: string, size: number, read: () => number | bigint) => {
    if (left < size) return
    const value = read()
    out.push({
      name,
      value:
        typeof value === 'number' && !Number.isInteger(value) ? String(value) : value.toString(),
    })
  }
  add('8-bit', 1, () => view.getUint8(0))
  add('8-bit, signed', 1, () => view.getInt8(0))
  add('16-bit', 2, () => view.getUint16(0, little))
  add('16-bit, signed', 2, () => view.getInt16(0, little))
  add('32-bit', 4, () => view.getUint32(0, little))
  add('32-bit, signed', 4, () => view.getInt32(0, little))
  add('64-bit', 8, () => view.getBigUint64(0, little))
  add('64-bit, signed', 8, () => view.getBigInt64(0, little))
  add('32-bit decimal', 4, () => view.getFloat32(0, little))
  add('64-bit decimal', 8, () => view.getFloat64(0, little))
  return out
}
