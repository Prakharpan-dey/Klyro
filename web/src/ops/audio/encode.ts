import { remix, resample } from './edit'
import { AudioError, frameCount, type Pcm } from './types'
import { encodeWav } from './wav'

/**
 * Writing sound back to a file. WAV is written here by hand; the compressed
 * formats go through mediabunny, using the browser's own AAC and Opus encoders
 * and, for MP3, a WebAssembly encoder served from this site and loaded only
 * when an MP3 is asked for.
 */

export type AudioFormat = 'mp3' | 'wav' | 'm4a' | 'ogg'

export interface FormatSpec {
  label: string
  extension: string
  mime: string
  /** false for WAV, which has no bitrate to choose */
  lossy: boolean
  /** what to say under the picker */
  hint: string
}

export const FORMATS: Record<AudioFormat, FormatSpec> = {
  mp3: {
    label: 'MP3',
    extension: 'mp3',
    mime: 'audio/mpeg',
    lossy: true,
    hint: 'Plays on anything, from a car stereo to a smart speaker',
  },
  m4a: {
    label: 'M4A',
    extension: 'm4a',
    mime: 'audio/mp4',
    lossy: true,
    hint: 'AAC, as Apple devices and most phones record it; smaller than MP3 at the same quality',
  },
  ogg: {
    label: 'OGG',
    extension: 'ogg',
    mime: 'audio/ogg',
    lossy: true,
    hint: 'Opus, the best quality for its size; not every older player reads it',
  },
  wav: {
    label: 'WAV',
    extension: 'wav',
    mime: 'audio/wav',
    lossy: false,
    hint: 'Uncompressed 16-bit: no loss at all, about 10 MB a minute',
  },
}

export const FORMAT_ORDER: AudioFormat[] = ['mp3', 'm4a', 'ogg', 'wav']

export const BITRATES = [96, 128, 192, 256, 320] as const
export type Kbps = (typeof BITRATES)[number]

/** The format a file already is, if it is one we write. */
export function formatOfName(name: string): AudioFormat | undefined {
  const ext = /\.([a-z0-9]+)$/i.exec(name)?.[1]?.toLowerCase()
  if (ext === 'mp3' || ext === 'wav' || ext === 'm4a' || ext === 'ogg') return ext
  if (ext === 'aac' || ext === 'mp4') return 'm4a'
  if (ext === 'opus' || ext === 'oga') return 'ogg'
  return undefined
}

/** The encoders each want something slightly different going in. */
interface Plan {
  codec: 'mp3' | 'aac' | 'opus'
  sampleRate: number
  channels: number
  /** the nearest bitrate the encoder accepts */
  kbps: number
}

export function planEncode(format: Exclude<AudioFormat, 'wav'>, pcm: Pcm, kbps: number): Plan {
  const channels = Math.min(2, pcm.channels.length)
  if (format === 'ogg') {
    // Opus runs at 48 kHz, whatever goes in
    return { codec: 'opus', sampleRate: 48000, channels, kbps: Math.min(256, kbps) }
  }
  if (format === 'm4a') {
    const sampleRate = pcm.sampleRate === 44100 || pcm.sampleRate === 48000 ? pcm.sampleRate : 48000
    return { codec: 'aac', sampleRate, channels, kbps: Math.min(256, kbps) }
  }
  // MP3 tops out at 48 kHz; below 32 kHz the bitrates on offer stop being valid
  const sampleRate = [32000, 44100, 48000].includes(pcm.sampleRate)
    ? pcm.sampleRate
    : pcm.sampleRate > 48000
      ? 48000
      : 44100
  return { codec: 'mp3', sampleRate, channels, kbps }
}

let mp3Ready: Promise<void> | null = null

function mp3Encoder(): Promise<void> {
  mp3Ready ??= (async () => {
    const { canEncodeAudio } = await import('mediabunny')
    if (await canEncodeAudio('mp3').catch(() => false)) return
    const { registerMp3Encoder } = await import('@mediabunny/mp3-encoder')
    registerMp3Encoder()
  })()
  return mp3Ready
}

let supported: Promise<AudioFormat[]> | null = null

/** What this browser can write, in display order. Cached for the tab. */
export function supportedFormats(): Promise<AudioFormat[]> {
  supported ??= (async () => {
    const found: AudioFormat[] = ['mp3', 'wav']
    if (typeof AudioEncoder !== 'undefined') {
      const { canEncodeAudio, Quality } = await import('mediabunny')
      const quality = new Quality({ bitrate: 128_000 })
      const [aac, opus] = await Promise.all([
        canEncodeAudio('aac', { numberOfChannels: 2, sampleRate: 48000, quality }).catch(
          () => false,
        ),
        canEncodeAudio('opus', { numberOfChannels: 2, sampleRate: 48000, quality }).catch(
          () => false,
        ),
      ])
      if (aac) found.push('m4a')
      if (opus) found.push('ogg')
    }
    return FORMAT_ORDER.filter((f) => found.includes(f))
  })()
  return supported
}

export interface EncodeOptions {
  format: AudioFormat
  kbps?: number
  signal?: AbortSignal
  /** 0 to 1 */
  onFraction?: (fraction: number) => void
  /** the bitrate actually written, when the encoder could not take the one asked for */
  onKbps?: (kbps: number) => void
}

/**
 * The highest bitrate at or below the one asked for that this browser's
 * encoder accepts. Built-in AAC encoders differ: some stop at 192 kbps for
 * stereo, and asking for more fails the whole save rather than capping it.
 */
async function acceptedKbps(plan: Plan): Promise<number> {
  if (plan.codec === 'mp3') return plan.kbps
  const { canEncodeAudio, Quality } = await import('mediabunny')
  const ladder = [plan.kbps, ...[256, 192, 160, 128, 96, 64].filter((k) => k < plan.kbps)]
  for (const kbps of ladder) {
    const ok = await canEncodeAudio(plan.codec, {
      numberOfChannels: plan.channels,
      sampleRate: plan.sampleRate,
      quality: new Quality({ bitrate: kbps * 1000 }),
    }).catch(() => false)
    if (ok) return kbps
  }
  return plan.kbps // let the encoder say what is wrong
}

/** Lets the page paint between chunks, so a long encode does not freeze it. */
const breathe = () => new Promise<void>((resolve) => setTimeout(resolve, 0))

export async function encodeAudio(pcm: Pcm, options: EncodeOptions): Promise<Blob> {
  const spec = FORMATS[options.format]
  if (!frameCount(pcm)) throw new AudioError('There is no sound left to save.')

  if (options.format === 'wav') {
    options.onFraction?.(1)
    return new Blob([encodeWav(pcm)], { type: spec.mime })
  }

  const plan = planEncode(options.format, pcm, options.kbps ?? 192)
  if (plan.codec === 'mp3') await mp3Encoder()
  plan.kbps = await acceptedKbps(plan)
  options.onKbps?.(plan.kbps)
  const ready = remix(resample(pcm, plan.sampleRate), plan.channels)

  const {
    AudioSample,
    AudioSampleSource,
    BufferTarget,
    Mp3OutputFormat,
    Mp4OutputFormat,
    OggOutputFormat,
    Output,
    Quality,
  } = await import('mediabunny')

  const output = new Output({
    format:
      plan.codec === 'mp3'
        ? new Mp3OutputFormat()
        : plan.codec === 'aac'
          ? new Mp4OutputFormat()
          : new OggOutputFormat(),
    target: new BufferTarget(),
  })
  const source = new AudioSampleSource({
    codec: plan.codec,
    quality: new Quality({ bitrate: plan.kbps * 1000 }),
  })
  output.addAudioTrack(source)

  const abort = () => void output.cancel()
  options.signal?.addEventListener('abort', abort, { once: true })

  try {
    await output.start()
    const total = frameCount(ready)
    // one second at a time: small enough to report progress, large enough to be quick
    const chunk = ready.sampleRate
    for (let from = 0; from < total; from += chunk) {
      if (options.signal?.aborted) throw new DOMException('Stopped', 'AbortError')
      const length = Math.min(chunk, total - from)
      const data = new Float32Array(length * plan.channels)
      ready.channels.forEach((channel, c) =>
        data.set(channel.subarray(from, from + length), c * length),
      )
      const sample = new AudioSample({
        data,
        format: 'f32-planar',
        numberOfChannels: plan.channels,
        sampleRate: ready.sampleRate,
        timestamp: from / ready.sampleRate,
      })
      await source.add(sample)
      sample.close()
      options.onFraction?.((from + length) / total)
      if ((from / chunk) % 20 === 19) await breathe()
    }
    source.close()
    await output.finalize()
  } catch (err) {
    if (options.signal?.aborted) throw new DOMException('Stopped', 'AbortError')
    throw new AudioError(
      `This browser could not write ${spec.label}${err instanceof Error && err.message ? `: ${err.message}` : '.'}`,
    )
  } finally {
    options.signal?.removeEventListener('abort', abort)
  }

  const buffer = output.target.buffer
  if (!buffer) throw new AudioError(`The ${spec.label} came back empty.`)
  return new Blob([buffer], { type: spec.mime })
}
