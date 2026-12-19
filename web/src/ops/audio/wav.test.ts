import { describe, expect, it } from 'vitest'
import { encodeWav } from './wav'

const ascii = (view: DataView, at: number, n: number) =>
  String.fromCharCode(...Array.from({ length: n }, (_, i) => view.getUint8(at + i)))

describe('encodeWav', () => {
  const pcm = {
    sampleRate: 44100,
    channels: [Float32Array.of(0, 1, -1, 2), Float32Array.of(0.5, -0.5, 0, -2)],
  }
  const buffer = encodeWav(pcm)
  const view = new DataView(buffer)

  it('writes a canonical 44-byte header', () => {
    expect(buffer.byteLength).toBe(44 + 4 * 2 * 2)
    expect(ascii(view, 0, 4)).toBe('RIFF')
    expect(view.getUint32(4, true)).toBe(36 + 16)
    expect(ascii(view, 8, 4)).toBe('WAVE')
    expect(ascii(view, 12, 4)).toBe('fmt ')
    expect(view.getUint32(16, true)).toBe(16)
    expect(view.getUint16(20, true)).toBe(1)
    expect(view.getUint16(22, true)).toBe(2)
    expect(view.getUint32(24, true)).toBe(44100)
    expect(view.getUint32(28, true)).toBe(44100 * 4)
    expect(view.getUint16(32, true)).toBe(4)
    expect(view.getUint16(34, true)).toBe(16)
    expect(ascii(view, 36, 4)).toBe('data')
    expect(view.getUint32(40, true)).toBe(16)
  })

  it('interleaves the channels and clamps overs', () => {
    const samples = Array.from(new Int16Array(buffer, 44))
    expect(samples).toEqual([0, 16384, 32767, -16384, -32768, 0, 32767, -32768])
  })

  it('writes a mono file with no samples', () => {
    const empty = encodeWav({ sampleRate: 8000, channels: [new Float32Array(0)] })
    expect(empty.byteLength).toBe(44)
    expect(new DataView(empty).getUint16(22, true)).toBe(1)
  })
})
