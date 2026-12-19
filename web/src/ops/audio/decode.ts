import { AudioError, MAX_AUDIO_SECONDS, type Pcm } from './types'

/**
 * Reading a sound file into samples, with the browser's own decoder.
 *
 * The header is read first, through mediabunny, for two reasons: a file over
 * the length limit is turned away before gigabytes are allocated for it, and
 * the decoder can be asked to keep the file's own sample rate instead of
 * quietly converting everything to whatever the sound card runs at.
 */

export interface AudioHeader {
  sampleRate?: number
  channels?: number
  durationSec?: number
}

async function readHeader(file: File): Promise<AudioHeader> {
  try {
    const { ALL_FORMATS, BlobSource, Input } = await import('mediabunny')
    const input = new Input({ formats: ALL_FORMATS, source: new BlobSource(file) })
    const track = await input.getPrimaryAudioTrack()
    if (!track) return {}
    return {
      sampleRate: track.sampleRate,
      channels: track.numberOfChannels,
      durationSec: await input.computeDuration(),
    }
  } catch {
    // a format mediabunny does not know can still be one the browser decodes
    return {}
  }
}

/** OfflineAudioContext only takes rates in this range. */
function usableRate(rate: number | undefined): number {
  return rate && rate >= 8000 && rate <= 384000 ? rate : 48000
}

function tooLong(seconds: number): AudioError {
  const hours = (seconds / 3600).toFixed(1)
  return new AudioError(
    `This recording is ${hours} hours long. Two hours is the most a browser tab can hold in memory at once; split it on the device it came from first.`,
  )
}

async function decode(file: File): Promise<Pcm> {
  if (!file.size) throw new AudioError(`${file.name} is empty.`)

  const header = await readHeader(file)
  if (header.durationSec && header.durationSec > MAX_AUDIO_SECONDS) {
    throw tooLong(header.durationSec)
  }

  if (typeof OfflineAudioContext === 'undefined') {
    throw new AudioError(
      'This browser has no audio decoder. A current Chrome, Edge, Firefox or Safari does.',
    )
  }

  const context = new OfflineAudioContext(1, 1, usableRate(header.sampleRate))
  let buffer: AudioBuffer
  try {
    buffer = await context.decodeAudioData(await file.arrayBuffer())
  } catch {
    throw new AudioError(
      `This browser cannot read the sound in ${file.name}. It may be damaged, or in a format this browser does not play; WAV, MP3 and M4A work everywhere.`,
    )
  }

  if (buffer.duration > MAX_AUDIO_SECONDS) throw tooLong(buffer.duration)
  if (!buffer.length) throw new AudioError(`${file.name} has no sound in it.`)

  return {
    sampleRate: buffer.sampleRate,
    channels: Array.from({ length: buffer.numberOfChannels }, (_, c) => buffer.getChannelData(c)),
  }
}

const cache = new WeakMap<File, Promise<Pcm>>()

/**
 * The decoded file. The preview and the run share one decode: the same File
 * gives back the same samples until it is dropped. Callers must not write to
 * the arrays; every edit in edit.ts returns new ones.
 */
export function decodeAudio(file: File): Promise<Pcm> {
  let pending = cache.get(file)
  if (!pending) {
    pending = decode(file)
    cache.set(file, pending)
    // a failure is not remembered, so dropping the same file again retries
    pending.catch(() => cache.delete(file))
  }
  return pending
}
