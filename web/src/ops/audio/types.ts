/**
 * Decoded sound, one Float32Array per channel, samples in -1..1.
 *
 * Kept as plain arrays instead of an AudioBuffer so every edit is a pure
 * function that runs, and is tested, outside a browser.
 */
export interface Pcm {
  sampleRate: number
  channels: Float32Array[]
}

/** Raised with a sentence that can be shown to the reader as it is. */
export class AudioError extends Error {}

/**
 * Two hours of stereo at 48 kHz is about 1.4 GB once decoded. Past that a tab
 * is likely to be killed before the work finishes, so the file is turned away.
 */
export const MAX_AUDIO_SECONDS = 2 * 60 * 60

export function frameCount(pcm: Pcm): number {
  return pcm.channels[0]?.length ?? 0
}

export function durationOf(pcm: Pcm): number {
  return pcm.sampleRate ? frameCount(pcm) / pcm.sampleRate : 0
}

/** 0.1 s precision is what a reader can hear; finer only adds noise to the label. */
export function formatStamp(seconds: number): string {
  const safe = Math.max(0, seconds)
  const tenths = Math.round(safe * 10)
  const whole = Math.floor(tenths / 10)
  const h = Math.floor(whole / 3600)
  const m = Math.floor(whole / 60) % 60
  const s = whole % 60
  const mm = h ? String(m).padStart(2, '0') : String(m)
  return `${h ? `${h}:` : ''}${mm}:${String(s).padStart(2, '0')}.${tenths % 10}`
}
