import { frameCount, type Pcm } from './types'

/**
 * A 16-bit PCM WAV, written by hand. It is 44 bytes of header and the samples
 * interleaved: every player reads it, and it needs no encoder to load.
 */
export function encodeWav(pcm: Pcm): ArrayBuffer {
  const channels = pcm.channels.length
  const frames = frameCount(pcm)
  const blockAlign = channels * 2
  const dataBytes = frames * blockAlign
  const buffer = new ArrayBuffer(44 + dataBytes)
  const view = new DataView(buffer)

  const text = (at: number, value: string) => {
    for (let i = 0; i < value.length; i++) view.setUint8(at + i, value.charCodeAt(i))
  }

  text(0, 'RIFF')
  view.setUint32(4, 36 + dataBytes, true)
  text(8, 'WAVE')
  text(12, 'fmt ')
  view.setUint32(16, 16, true) // size of the fmt chunk
  view.setUint16(20, 1, true) // integer PCM
  view.setUint16(22, channels, true)
  view.setUint32(24, pcm.sampleRate, true)
  view.setUint32(28, pcm.sampleRate * blockAlign, true)
  view.setUint16(32, blockAlign, true)
  view.setUint16(34, 16, true)
  text(36, 'data')
  view.setUint32(40, dataBytes, true)

  const samples = new Int16Array(buffer, 44, frames * channels)
  for (let c = 0; c < channels; c++) {
    const channel = pcm.channels[c]
    for (let i = 0; i < frames; i++) {
      const v = Math.max(-1, Math.min(1, channel[i]))
      // the negative side has one more step than the positive side
      samples[i * channels + c] = v < 0 ? Math.round(v * 0x8000) : Math.round(v * 0x7fff)
    }
  }
  return buffer
}
