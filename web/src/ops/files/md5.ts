/**
 * MD5 (RFC 1321), fed in pieces.
 *
 * WebCrypto refuses MD5 on purpose, and rightly so for anything that needs to
 * resist an attacker. It is still what download pages print next to a file, so
 * checking against one needs it. Never use this for anything secret.
 */

// per-round shift amounts
const S = [
  7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14,
  20, 5, 9, 14, 20, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 6, 10, 15, 21, 6,
  10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21,
]

// floor(abs(sin(i + 1)) * 2^32)
const K = Int32Array.from({ length: 64 }, (_, i) => Math.floor(Math.abs(Math.sin(i + 1)) * 2 ** 32))

export class Md5 {
  private a = 0x67452301
  private b = 0xefcdab89 | 0
  private c = 0x98badcfe | 0
  private d = 0x10325476
  /** a partial block carried over between updates */
  private tail = new Uint8Array(64)
  private tailLength = 0
  private length = 0
  private words = new Int32Array(16)

  update(bytes: Uint8Array): this {
    this.length += bytes.length
    let i = 0
    if (this.tailLength) {
      const take = Math.min(64 - this.tailLength, bytes.length)
      this.tail.set(bytes.subarray(0, take), this.tailLength)
      this.tailLength += take
      i = take
      if (this.tailLength < 64) return this
      this.block(this.tail, 0)
      this.tailLength = 0
    }
    for (; i + 64 <= bytes.length; i += 64) this.block(bytes, i)
    if (i < bytes.length) {
      this.tail.set(bytes.subarray(i))
      this.tailLength = bytes.length - i
    }
    return this
  }

  digest(): Uint8Array {
    const bits = this.length * 8
    const padLength = this.tailLength < 56 ? 56 - this.tailLength : 120 - this.tailLength
    const pad = new Uint8Array(padLength + 8)
    pad[0] = 0x80
    // the bit length, little-endian, as 64 bits; split since JS bit ops are 32-bit
    const low = bits >>> 0
    const high = Math.floor(bits / 2 ** 32) >>> 0
    for (let k = 0; k < 4; k++) {
      pad[padLength + k] = (low >>> (8 * k)) & 0xff
      pad[padLength + 4 + k] = (high >>> (8 * k)) & 0xff
    }
    const length = this.length
    this.update(pad)
    this.length = length

    const out = new Uint8Array(16)
    const view = new DataView(out.buffer)
    view.setInt32(0, this.a, true)
    view.setInt32(4, this.b, true)
    view.setInt32(8, this.c, true)
    view.setInt32(12, this.d, true)
    return out
  }

  hex(): string {
    return toHex(this.digest())
  }

  private block(bytes: Uint8Array, at: number) {
    const w = this.words
    for (let j = 0; j < 16; j++) {
      const p = at + j * 4
      w[j] = bytes[p] | (bytes[p + 1] << 8) | (bytes[p + 2] << 16) | (bytes[p + 3] << 24)
    }
    let a = this.a
    let b = this.b
    let c = this.c
    let d = this.d
    for (let j = 0; j < 64; j++) {
      let f: number
      let g: number
      if (j < 16) {
        f = (b & c) | (~b & d)
        g = j
      } else if (j < 32) {
        f = (d & b) | (~d & c)
        g = (5 * j + 1) & 15
      } else if (j < 48) {
        f = b ^ c ^ d
        g = (3 * j + 5) & 15
      } else {
        f = c ^ (b | ~d)
        g = (7 * j) & 15
      }
      const sum = (a + f + K[j] + w[g]) | 0
      a = d
      d = c
      c = b
      b = (b + ((sum << S[j]) | (sum >>> (32 - S[j])))) | 0
    }
    this.a = (this.a + a) | 0
    this.b = (this.b + b) | 0
    this.c = (this.c + c) | 0
    this.d = (this.d + d) | 0
  }
}

export function toHex(bytes: Uint8Array): string {
  let out = ''
  for (const byte of bytes) out += byte.toString(16).padStart(2, '0')
  return out
}

export function md5(bytes: Uint8Array): string {
  return new Md5().update(bytes).hex()
}
