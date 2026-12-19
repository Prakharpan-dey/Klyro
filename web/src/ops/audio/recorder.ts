/**
 * The parts of recording that are not the browser: reading a level off the
 * microphone, picking a format the recorder can write, and saying plainly why
 * the microphone could not be opened.
 */

/** Quieter than this shows as an empty meter. */
export const METER_FLOOR_DB = -60

/** Root-mean-square level of a block of samples, in dBFS. Silence is -Infinity. */
export function rmsDb(samples: Float32Array): number {
  if (!samples.length) return -Infinity
  let sum = 0
  for (let i = 0; i < samples.length; i++) sum += samples[i] * samples[i]
  const rms = Math.sqrt(sum / samples.length)
  return rms > 0 ? 20 * Math.log10(rms) : -Infinity
}

/** A level in dBFS as a meter position from 0 to 1, linear in decibels. */
export function meterFraction(db: number): number {
  if (!Number.isFinite(db) || db <= METER_FLOOR_DB) return 0
  return Math.min(1, (db - METER_FLOOR_DB) / -METER_FLOOR_DB)
}

/** Ordered by preference; Safari only does MP4, the rest do WebM with Opus. */
const RECORDING_TYPES = [
  'audio/webm;codecs=opus',
  'audio/ogg;codecs=opus',
  'audio/webm',
  'audio/mp4',
]

/** The first type the recorder supports, or '' to let it pick its own. */
export function pickRecordingType(isSupported: (type: string) => boolean): string {
  return RECORDING_TYPES.find((type) => isSupported(type)) ?? ''
}

/** A sentence for each way getUserMedia can say no. */
export function micErrorMessage(err: unknown): string {
  const name = err instanceof Error || err instanceof DOMException ? err.name : ''
  switch (name) {
    case 'NotAllowedError':
    case 'PermissionDeniedError':
    case 'SecurityError':
      return 'Microphone access is blocked. Allow it from the icon next to the address bar, then press record again.'
    case 'NotFoundError':
    case 'DevicesNotFoundError':
    case 'OverconstrainedError':
      return 'No microphone was found. Plug one in or switch it on, then press record again.'
    case 'NotReadableError':
    case 'TrackStartError':
    case 'AbortError':
      return 'The microphone is busy or switched off. Close any other app using it, then try again.'
    case 'Unsupported':
      return 'This browser cannot record here. Recording needs a secure (https) page in a current Chrome, Edge, Firefox or Safari.'
    default:
      return 'The microphone could not be opened. Check that it is connected and allowed for this site.'
  }
}
