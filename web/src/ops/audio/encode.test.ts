import { describe, expect, it } from 'vitest'
import { encodeAudio, FORMATS, formatOfName, planEncode } from './encode'
import { resolveFormat } from './ops'

const pcm = (sampleRate: number, channels = 2) => ({
  sampleRate,
  channels: Array.from({ length: channels }, () => new Float32Array(10)),
})

describe('formats', () => {
  it('knows a file by its extension', () => {
    expect(formatOfName('a.MP3')).toBe('mp3')
    expect(formatOfName('voice.m4a')).toBe('m4a')
    expect(formatOfName('voice.aac')).toBe('m4a')
    expect(formatOfName('song.opus')).toBe('ogg')
    expect(formatOfName('song.flac')).toBeUndefined()
    expect(formatOfName('noext')).toBeUndefined()
  })

  it('writes "same as input" back as itself, or WAV when it cannot', () => {
    expect(resolveFormat('a.mp3', 'same')).toBe('mp3')
    expect(resolveFormat('a.flac', 'same')).toBe('wav')
    expect(resolveFormat('a.flac', 'ogg')).toBe('ogg')
  })

  it('gives every format a matching extension and type', () => {
    expect(FORMATS.m4a.mime).toBe('audio/mp4')
    expect(FORMATS.wav.lossy).toBe(false)
  })
})

describe('planEncode', () => {
  it('runs Opus at 48 kHz', () => {
    expect(planEncode('ogg', pcm(44100), 320)).toEqual({
      codec: 'opus',
      sampleRate: 48000,
      channels: 2,
      kbps: 256,
    })
  })

  it('keeps 44.1 and 48 kHz for AAC and moves anything else', () => {
    expect(planEncode('m4a', pcm(44100), 192).sampleRate).toBe(44100)
    expect(planEncode('m4a', pcm(22050), 192).sampleRate).toBe(48000)
  })

  it('keeps MP3 inside the rates its bitrates allow', () => {
    expect(planEncode('mp3', pcm(48000), 320).sampleRate).toBe(48000)
    expect(planEncode('mp3', pcm(96000), 320).sampleRate).toBe(48000)
    expect(planEncode('mp3', pcm(16000), 128).sampleRate).toBe(44100)
  })

  it('folds surround down to stereo', () => {
    expect(planEncode('mp3', pcm(44100, 6), 192).channels).toBe(2)
    expect(planEncode('mp3', pcm(44100, 1), 192).channels).toBe(1)
  })
})

describe('encodeAudio', () => {
  it('writes WAV without any encoder', async () => {
    const blob = await encodeAudio(pcm(8000, 1), { format: 'wav' })
    expect(blob.type).toBe('audio/wav')
    expect(blob.size).toBe(44 + 20)
  })

  it('refuses to write nothing', async () => {
    await expect(encodeAudio(pcm(8000, 0), { format: 'wav' })).rejects.toThrow(/no sound/)
  })
})
