/**
 * CRC-32 as zip, gzip and PNG use it (IEEE 802.3, reflected, poly 0xEDB88320).
 *
 * Incremental, so a large file can be fed through in slices instead of being
 * held in memory whole.
 */

const TABLE = (() => {
  const table = new Uint32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    table[n] = c >>> 0
  }
  return table
})()

export class Crc32 {
  private crc = 0xffffffff

  update(bytes: Uint8Array): this {
    let c = this.crc
    for (let i = 0; i < bytes.length; i++) c = TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8)
    this.crc = c
    return this
  }

  /** the checksum as an unsigned 32-bit number */
  value(): number {
    return (this.crc ^ 0xffffffff) >>> 0
  }

  hex(): string {
    return this.value().toString(16).padStart(8, '0')
  }
}

export function crc32(bytes: Uint8Array): number {
  return new Crc32().update(bytes).value()
}
