/** Recording a screen or a camera: the parts that are not the page. */

/**
 * In order of preference. MP4 plays everywhere, and not every browser can write
 * it while recording.
 */
const TYPES = [
  'video/mp4;codecs=avc1.640028,mp4a.40.2',
  'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
  'video/webm;codecs=vp9,opus',
  'video/webm;codecs=vp8,opus',
  'video/webm',
  'video/mp4',
]

export const pickVideoType = (isSupported: (type: string) => boolean): string =>
  TYPES.find((type) => isSupported(type)) ?? ''

export type RecordFrom = 'screen' | 'camera'

/** A sentence for each way a browser can say no. */
export function recordProblem(error: unknown, from: RecordFrom): string {
  const name = error instanceof Error || error instanceof DOMException ? error.name : ''
  if (name === 'Unsupported') {
    return from === 'screen'
      ? 'This browser cannot record the screen. Phones and tablets do not offer it at all; a current Chrome, Edge, Firefox or Safari on a computer does.'
      : 'This browser cannot record here. A current Chrome, Edge, Firefox or Safari does.'
  }
  if (name === 'Ended')
    return 'Sharing ended before the recording began. Press record to start anew.'
  if (name === 'NotAllowedError' || name === 'SecurityError') {
    return from === 'screen'
      ? 'Nothing was shared. Press record again and choose what to show. On a Mac the browser also needs to be allowed in System Settings, under Screen Recording.'
      : 'The camera or microphone is blocked. Allow it from the icon next to the address bar, then try again.'
  }
  if (name === 'NotFoundError' || name === 'OverconstrainedError') {
    return from === 'screen'
      ? 'There is nothing here that could be recorded.'
      : 'No camera or microphone was found. Plug one in, or switch the microphone off here.'
  }
  if (name === 'NotReadableError' || name === 'AbortError') {
    return 'It could not be opened. Another app may be using it; close that and try again.'
  }
  return 'The recording could not be started. Check that the camera, microphone or screen is allowed for this site.'
}

/** "screen-2026-12-24-15.04", in the time of the visitor. */
export function recordingName(from: RecordFrom, when: Date): string {
  const two = (value: number) => String(value).padStart(2, '0')
  return `${from}-${when.getFullYear()}-${two(when.getMonth() + 1)}-${two(when.getDate())}-${two(when.getHours())}.${two(when.getMinutes())}`
}

export interface Finished {
  blob: Blob
  ending: 'mp4' | 'webm'
  /** nothing when it could not be told */
  seconds?: number
}

/**
 * A recorder writes without knowing when it will end, so its files say nothing
 * of their length and cannot be wound forward. Copied over into a new file, bit
 * by bit and without losing quality, they can. If that fails the first file is
 * still a good one.
 */
export async function finishRecording(recorded: Blob): Promise<Finished> {
  const ending = recorded.type.includes('mp4') ? 'mp4' : 'webm'
  try {
    const {
      ALL_FORMATS,
      BlobSource,
      BufferTarget,
      Conversion,
      Input,
      Mp4OutputFormat,
      Output,
      WebMOutputFormat,
    } = await import('mediabunny')
    const input = new Input({ formats: ALL_FORMATS, source: new BlobSource(recorded) })
    const output = new Output({
      format:
        ending === 'mp4' ? new Mp4OutputFormat({ fastStart: 'in-memory' }) : new WebMOutputFormat(),
      target: new BufferTarget(),
    })
    const conversion = await Conversion.init({ input, output })
    if (!conversion.isValid || conversion.discardedTracks.length) throw new Error('cannot copy')
    await conversion.execute()
    const seconds = await input.computeDuration()
    input.dispose()
    return { blob: new Blob([output.target.buffer!], { type: `video/${ending}` }), ending, seconds }
  } catch {
    return { blob: recorded, ending }
  }
}
