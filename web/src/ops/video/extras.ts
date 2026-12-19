import type { AudioSample, VideoSample } from 'mediabunny'
import { baseName } from '../pdf/load'
import type { OutputFile, Progress } from '../types'
import { CONTAINERS, containerOf, defaultAudioCodec, defaultVideoCodec } from './compatibility'
import { MAX_VIDEO_BYTES, probeCapability, runConversion, VideoEngineError } from './engine'

/**
 * Four jobs the plain conversion cannot do on its own: crop the picture, change
 * the speed, pull stills out, and play the clip backwards. The arithmetic is
 * kept apart from the decoding so it can be tested without a browser.
 */

const clamp = (n: number, low: number, high: number) => Math.min(high, Math.max(low, n))
const even = (n: number) => Math.floor(n / 2) * 2

// ─── crop ────────────────────────────────────────────────────────────────────

export interface Size {
  width: number
  height: number
}

/** Fractions of the frame, measured from its top-left corner. */
export interface FractionBox {
  x: number
  y: number
  w: number
  h: number
}

export interface PixelRect {
  left: number
  top: number
  width: number
  height: number
}

/** Below this an encoder either refuses or produces mush. */
export const MIN_CROP_SIDE = 16

export const CROP_RATIOS = {
  free: undefined,
  '1:1': 1,
  '4:5': 4 / 5,
  '9:16': 9 / 16,
  '16:9': 16 / 9,
} as const

export type CropShape = keyof typeof CROP_RATIOS

/** The largest centred box of a pixel shape inside the frame. */
export function ratioBox(size: Size, ratio: number | undefined): FractionBox {
  if (!ratio || !size.width || !size.height) return { x: 0, y: 0, w: 1, h: 1 }
  const frameRatio = size.width / size.height
  if (frameRatio > ratio) {
    const w = ratio / frameRatio
    return { x: (1 - w) / 2, y: 0, w, h: 1 }
  }
  const h = frameRatio / ratio
  return { x: 0, y: (1 - h) / 2, w: 1, h }
}

/**
 * The box in output pixels. Video encoders work on 2×2 blocks of colour, so
 * every side and offset is even; the box shrinks by a pixel rather than grow
 * past the edge.
 */
export function cropPixels(box: FractionBox, size: Size): PixelRect {
  const maxW = even(size.width)
  const maxH = even(size.height)
  const minW = Math.min(MIN_CROP_SIDE, maxW)
  const minH = Math.min(MIN_CROP_SIDE, maxH)
  const width = clamp(even(Math.round(box.w * size.width)), minW, maxW)
  const height = clamp(even(Math.round(box.h * size.height)), minH, maxH)
  const left = clamp(even(Math.round(box.x * size.width)), 0, even(size.width - width))
  const top = clamp(even(Math.round(box.y * size.height)), 0, even(size.height - height))
  return { left, top, width, height }
}

export function cropVideo(
  file: File,
  rect: PixelRect,
  onProgress?: Progress,
  signal?: AbortSignal,
): Promise<OutputFile> {
  const container = containerOf(file) ?? 'mp4'
  return single(file, onProgress, async (onFraction, source) => {
    const bitrate = matchedBitrate(source, { ...rect, fps: source.fps })
    const result = await runConversion(file, {
      container,
      video: { crop: rect, bitrate },
      signal,
      onFraction,
    })
    return {
      ...result,
      name: `${baseName(file.name)}-cropped.${CONTAINERS[container].extension}`,
      note: `from ${rect.left}, ${rect.top}`,
      width: rect.width,
      height: rect.height,
    }
  })
}

// ─── bitrate ─────────────────────────────────────────────────────────────────

/** Below this a re-encode turns to mush whatever the frame size. */
const MIN_VIDEO_BPS = 120_000

/**
 * The bitrate that keeps the look the source had: its bits per pixel per
 * frame, spent on the new frame size and rate. Never above the source's own
 * bitrate, so cropping or changing speed cannot make the picture heavier.
 * Undefined when the source does not say, which leaves the encoder's default.
 */
export function matchedBitrate(
  source: { width: number; height: number; fps: number; bps: number },
  target: { width: number; height: number; fps: number },
): number | undefined {
  if (!(source.bps > 0) || !(source.width * source.height * source.fps > 0)) return undefined
  const perPixel = source.bps / (source.width * source.height * source.fps)
  const wanted = perPixel * target.width * target.height * target.fps
  return Math.round(Math.min(source.bps, Math.max(Math.min(MIN_VIDEO_BPS, source.bps), wanted)))
}

// ─── speed ───────────────────────────────────────────────────────────────────

export const MIN_SPEED = 0.25
export const MAX_SPEED = 4
/** Faster footage would carry more frames a second than any screen shows. */
export const MAX_OUTPUT_FPS = 60

/** Frames a second after a speed change, under the cap that thinning keeps. */
export function speedFps(sourceFps: number, factor: number, maxFps = MAX_OUTPUT_FPS): number {
  return Math.min(sourceFps * factor, maxFps)
}

/**
 * The retimed frames reach the encoder with no frame rate declared, and some
 * hardware encoders then budget per frame as if it were 30 a second: 39 fps
 * comes out 30% over the asked bitrate. Asking for less above 30 fps keeps the
 * file under the source on those encoders and only a little lighter on the
 * ones that read the timestamps.
 */
export const ENCODER_DEFAULT_FPS = 30

export function speedBitrate(bps: number | undefined, outputFps: number): number | undefined {
  if (bps === undefined || !(outputFps > 0)) return bps
  return Math.round(bps * Math.min(1, ENCODER_DEFAULT_FPS / outputFps))
}

export function speedDuration(seconds: number, factor: number): number {
  return factor > 0 ? seconds / factor : seconds
}

/** "0.5×", "1.25×", "2×": no trailing zeros. */
export function speedLabel(factor: number): string {
  return `${Number(factor.toFixed(2))}×`
}

/**
 * Decides which frames survive a speed-up. At 4× a 30 fps clip would come out
 * at 120 fps, which doubles the file and shows nothing extra, so frames closer
 * together than the cap allows are dropped. Frames are kept on a schedule
 * rather than by count, which stays right on variable frame rate phone footage.
 */
export function frameThinner(maxFps = MAX_OUTPUT_FPS) {
  const gap = 1 / maxFps
  let next = -Infinity
  return (outputTime: number): boolean => {
    // a small tolerance so 60.0 fps of input is not read as 59.9
    if (outputTime + gap * 0.25 < next) return false
    next = outputTime + gap
    return true
  }
}

/**
 * Squeezes or stretches one chunk of sound by resampling it, so the pitch
 * follows the speed the way a tape played fast does. `start` is the first
 * output frame this chunk owns and `end` the one after its last; `inStart` is
 * the chunk's first input frame, counted from the start of the track. Frames
 * before the chunk read from `previous`, the last frame of the chunk before.
 */
export function stretchChunk(
  planes: Float32Array[],
  inStart: number,
  previous: number[] | null,
  factor: number,
  start: number,
  end: number,
): Float32Array[] {
  const count = Math.max(0, end - start)
  return planes.map((plane, channel) => {
    const out = new Float32Array(count)
    const last = plane.length - 1
    const before = previous?.[channel] ?? plane[0] ?? 0
    for (let j = 0; j < count; j++) {
      const position = (start + j) * factor - inStart
      const i = Math.floor(position)
      const t = position - i
      const a = i < 0 ? before : plane[Math.min(i, last)]
      const b = i + 1 < 0 ? before : plane[Math.min(i + 1, last)]
      out[j] = a + (b - a) * t
    }
    return out
  })
}

/** Output frames a chunk ending at input frame `inEnd` may fill, given a factor. */
export function stretchEnd(inEnd: number, factor: number): number {
  return Math.floor(inEnd / factor + 1e-9)
}

function concatPlanes(planes: Float32Array[]): Float32Array {
  const frames = planes[0]?.length ?? 0
  const data = new Float32Array(frames * planes.length)
  planes.forEach((plane, i) => data.set(plane, i * frames))
  return data
}

function readPlanes(sample: AudioSample): Float32Array[] {
  return Array.from({ length: sample.numberOfChannels }, (_, planeIndex) => {
    const plane = new Float32Array(sample.numberOfFrames)
    sample.copyTo(plane, { planeIndex, format: 'f32-planar' })
    return plane
  })
}

export interface SpeedParams {
  factor: number
  keepSound: boolean
}

export async function changeSpeed(
  file: File,
  params: SpeedParams,
  onProgress?: Progress,
  signal?: AbortSignal,
): Promise<OutputFile> {
  const { AudioSample } = await import('mediabunny')
  const container = containerOf(file) ?? 'mp4'
  const factor = clamp(params.factor, MIN_SPEED, MAX_SPEED)
  const keep = frameThinner()

  const retime = (sample: VideoSample): VideoSample | null => {
    const time = sample.timestamp / factor
    if (!keep(time)) return null
    sample.setTimestamp(time)
    sample.setDuration(Math.max(sample.duration / factor, 1 / MAX_OUTPUT_FPS))
    return sample
  }

  // the sound is one continuous stream; these carry its position across chunks
  let inFrames = 0
  let outFrames: number | null = null
  let previous: number[] | null = null

  const stretch = (sample: AudioSample): AudioSample | null => {
    const rate = sample.sampleRate
    if (outFrames === null) {
      inFrames = Math.round(sample.timestamp * rate)
      outFrames = Math.round(inFrames / factor)
    }
    const planes = readPlanes(sample)
    const inEnd = inFrames + sample.numberOfFrames
    const end = stretchEnd(inEnd, factor)
    const out = stretchChunk(planes, inFrames, previous, factor, outFrames, end)
    const start = outFrames

    previous = planes.map((plane) => plane[plane.length - 1] ?? 0)
    inFrames = inEnd
    outFrames = Math.max(outFrames, end)
    if (!out[0]?.length) return null

    return new AudioSample({
      data: concatPlanes(out),
      format: 'f32-planar',
      numberOfChannels: sample.numberOfChannels,
      sampleRate: rate,
      timestamp: start / rate,
    })
  }

  return single(file, onProgress, async (onFraction, source) => {
    const fps = speedFps(source.fps, factor)
    const bitrate = speedBitrate(matchedBitrate(source, { ...source, fps }), fps)
    const result = await runConversion(file, {
      container,
      video: { process: retime, bitrate },
      audio: params.keepSound ? { process: stretch } : { discard: true },
      signal,
      onFraction,
    })
    return {
      ...result,
      name: `${baseName(file.name)}-${String(Number(factor.toFixed(2))).replace('.', '_')}x.${CONTAINERS[container].extension}`,
      note: `${speedLabel(factor)}${params.keepSound ? '' : ' · no sound'}`,
    }
  })
}

// ─── frames ──────────────────────────────────────────────────────────────────

export const MAX_FRAMES = 300
export type FrameFormat = 'png' | 'jpg'

export interface FramePlan {
  times: number[]
  /** how many more the request asked for than the cap allows */
  cut: number
}

/** One frame every `interval` seconds from the very start, under the cap. */
export function everyTimes(duration: number, interval: number, max: number): FramePlan {
  if (!(duration > 0) || !(interval > 0)) return { times: [], cut: 0 }
  const total = Math.floor((duration - 1e-6) / interval) + 1
  const count = Math.min(total, Math.max(0, max))
  // rounded to the millisecond so 0.1 steps do not drift into 0.30000000000000004
  const times = Array.from({ length: count }, (_, i) => Math.round(i * interval * 1000) / 1000)
  return { times, cut: total - count }
}

/** Reads "12", "12.5", "1:05", "1:05.2" or "1:02:03" as seconds. */
export function parseStamp(text: string): number | undefined {
  if (!/^\d+(\.\d+)?$|^\d+(:\d{1,2}){1,2}(\.\d+)?$/.test(text)) return undefined
  const parts = text.split(':').map(Number)
  if (parts.slice(1).some((p) => p >= 60)) return undefined
  return parts.reduce((total, part) => total * 60 + part, 0)
}

export interface ParsedStamps extends FramePlan {
  /** what was typed but could not be used, word for word */
  rejected: string[]
}

/** Typed moments, sorted, without repeats, inside the clip and under the cap. */
export function parseStamps(text: string, duration: number, max: number): ParsedStamps {
  const rejected: string[] = []
  const found = new Set<number>()
  for (const token of text.split(/[\s,;]+/).filter(Boolean)) {
    const seconds = parseStamp(token)
    if (seconds === undefined || seconds >= duration) rejected.push(token)
    else found.add(Math.round(seconds * 1000) / 1000)
  }
  const all = [...found].sort((a, b) => a - b)
  return { times: all.slice(0, max), cut: Math.max(0, all.length - max), rejected }
}

/** "clip-01m05.20s.png": sorts in time order in any file browser. */
export function frameName(base: string, seconds: number, format: FrameFormat): string {
  // rounded first, so 59.999 reads as a minute and not as "60" seconds
  const hundredths = Math.round(seconds * 100)
  const minutes = Math.floor(hundredths / 6000)
  const rest = ((hundredths % 6000) / 100).toFixed(2).padStart(5, '0')
  return `${base}-${String(minutes).padStart(2, '0')}m${rest}s.${format}`
}

function needDecoder() {
  if (typeof VideoDecoder === 'undefined') {
    throw new VideoEngineError(
      'no-webcodecs',
      'This browser cannot decode video on your device. Chrome, Edge, or Safari 16.4 and newer will.',
    )
  }
}

function tooLarge(file: File) {
  if (file.size > MAX_VIDEO_BYTES) {
    throw new VideoEngineError(
      'too-large',
      'This file is over 500 MB. A browser tab runs out of room before it finishes; trim it first.',
    )
  }
}

async function openVideoTrack(file: File) {
  const { ALL_FORMATS, BlobSource, Input } = await import('mediabunny')
  const input = new Input({ formats: ALL_FORMATS, source: new BlobSource(file) })
  const track = await input.getPrimaryVideoTrack().catch(() => null)
  if (!track)
    throw new VideoEngineError('undecodable', 'There is no picture in this file to work on.')
  if (!(await track.canDecode())) {
    throw new VideoEngineError(
      'undecodable',
      `This browser cannot decode ${track.codec ? `the ${track.codec.toUpperCase()} video` : 'the kind of video'} in this file. An MP4 from a phone or camera usually works.`,
    )
  }
  return { input, track }
}

function canvasBlob(
  canvas: HTMLCanvasElement | OffscreenCanvas,
  type: string,
  quality?: number,
): Promise<Blob> {
  if ('convertToBlob' in canvas) return canvas.convertToBlob({ type, quality })
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('The frame could not be saved'))),
      type,
      quality,
    ),
  )
}

/** One frame as a PNG, for showing the picture a crop box sits on. */
export async function grabFrame(file: File, seconds: number): Promise<Blob> {
  needDecoder()
  const { CanvasSink } = await import('mediabunny')
  const { track } = await openVideoTrack(file)
  const start = await track.getFirstTimestamp()
  const frame = await new CanvasSink(track, { poolSize: 1 }).getCanvas(Math.max(start, seconds))
  if (!frame) throw new VideoEngineError('undecodable', 'No frame could be read from this clip.')
  return canvasBlob(frame.canvas, 'image/png')
}

/**
 * Small previews of the planned frames, as image URLs. The caller revokes them.
 * Stops quietly when `signal` fires, since the plan has changed under it.
 */
export async function thumbnails(
  file: File,
  times: number[],
  width: number,
  signal?: AbortSignal,
): Promise<{ time: number; url: string }[]> {
  needDecoder()
  const { CanvasSink } = await import('mediabunny')
  const { track } = await openVideoTrack(file)
  const sink = new CanvasSink(track, { width, poolSize: 0 })
  const out: { time: number; url: string }[] = []
  let i = 0
  for await (const frame of sink.canvasesAtTimestamps(times)) {
    const time = times[i++]
    if (signal?.aborted) break
    if (!frame) continue
    out.push({ time, url: URL.createObjectURL(await canvasBlob(frame.canvas, 'image/jpeg', 0.7)) })
  }
  return out
}

export interface FrameParams {
  times: number[]
  format: FrameFormat
  /** 0 to 1, for JPG */
  quality: number
}

export async function extractFrames(
  file: File,
  params: FrameParams,
  onProgress?: Progress,
  signal?: AbortSignal,
): Promise<OutputFile> {
  tooLarge(file)
  needDecoder()
  if (!params.times.length)
    throw new VideoEngineError('undecodable', 'There are no moments to save.')

  const { CanvasSink } = await import('mediabunny')
  const { track } = await openVideoTrack(file)
  const sink = new CanvasSink(track, { poolSize: 1 })
  const type = params.format === 'png' ? 'image/png' : 'image/jpeg'
  const base = baseName(file.name)
  const frames: File[] = []
  let size: Size = { width: 0, height: 0 }

  let i = 0
  for await (const frame of sink.canvasesAtTimestamps(params.times)) {
    if (signal?.aborted) throw new DOMException('Stopped', 'AbortError')
    const time = params.times[i++]
    onProgress?.(i, params.times.length + 1, `Frame ${i} of ${params.times.length}`)
    if (!frame) continue
    size = { width: frame.canvas.width, height: frame.canvas.height }
    const blob = await canvasBlob(
      frame.canvas,
      type,
      params.format === 'jpg' ? params.quality : undefined,
    )
    frames.push(new File([blob], frameName(base, time, params.format), { type }))
  }

  if (!frames.length) {
    throw new VideoEngineError('undecodable', 'No frames could be read at those moments.')
  }
  const missed = params.times.length - frames.length
  const warning = missed ? `${missed} of the moments had no frame to save` : undefined

  if (frames.length === 1) {
    onProgress?.(1, 1, 'Done')
    return { file: frames[0], sourceName: file.name, sourceSize: file.size, ...size, warning }
  }

  onProgress?.(params.times.length, params.times.length + 1, 'Packing the zip')
  const { default: JSZip } = await import('jszip')
  const zip = new JSZip()
  for (const frame of frames) zip.file(frame.name, frame)
  // PNG and JPG are already compressed; deflating them again only costs time
  const blob = await zip.generateAsync({ type: 'blob', compression: 'STORE' })
  onProgress?.(1, 1, 'Done')

  return {
    file: new File([blob], `${base}-frames.zip`, { type: 'application/zip' }),
    sourceName: file.name,
    sourceSize: file.size,
    ...size,
    note: `${frames.length} ${params.format.toUpperCase()} frames`,
    warning,
  }
}

// ─── reverse ─────────────────────────────────────────────────────────────────

/**
 * Backwards is the one direction a decoder cannot go: every frame leans on the
 * ones before it. So the clip is decoded a short window at a time from the end,
 * each window held as pictures and written out in reverse. That is why it is
 * capped: past a minute, or past 720p, the re-decoding and memory stop being
 * reasonable for a browser tab.
 */
export const MAX_REVERSE_SECONDS = 60
export const MAX_REVERSE_LONG = 1280
export const MAX_REVERSE_SHORT = 720
/** pixels held at once while a window is reversed; about 120 MB of RGBA */
const WINDOW_PIXEL_BUDGET = 30_000_000

/** A readable refusal, or undefined when the clip is short enough. */
export function reverseRefusal(duration: number): string | undefined {
  if (duration <= MAX_REVERSE_SECONDS + 0.05) return undefined
  const minutes = Math.floor(duration / 60)
  const seconds = Math.round(duration % 60)
  return `This clip runs ${minutes}:${String(seconds).padStart(2, '0')}. Reverse takes up to ${MAX_REVERSE_SECONDS} seconds, because every frame has to be decoded and held; cut the part you want with Trim Video first.`
}

/** The output frame: as the source, or shrunk to fit 720p in its own orientation. */
export function reverseSize(size: Size): Size & { scaled: boolean } {
  const landscape = size.width >= size.height
  const boxW = landscape ? MAX_REVERSE_LONG : MAX_REVERSE_SHORT
  const boxH = landscape ? MAX_REVERSE_SHORT : MAX_REVERSE_LONG
  const scale = Math.min(1, boxW / size.width, boxH / size.height)
  return {
    width: Math.max(2, even(Math.round(size.width * scale))),
    height: Math.max(2, even(Math.round(size.height * scale))),
    scaled: scale < 1,
  }
}

/**
 * Slices [start, end) into windows from the end backwards, each short enough
 * that its frames fit the memory budget.
 */
export function reverseWindows(
  start: number,
  end: number,
  fps: number,
  size: Size,
): [number, number][] {
  const perWindow = clamp(Math.floor(WINDOW_PIXEL_BUDGET / (size.width * size.height)), 8, 120)
  const span = perWindow / (fps > 0 ? fps : 30)
  const windows: [number, number][] = []
  for (let b = end; b > start + 1e-6; b -= span) windows.push([Math.max(start, b - span), b])
  return windows
}

/** Every channel back to front. */
export function reversePlanes(planes: Float32Array[]): Float32Array[] {
  return planes.map((plane) => plane.slice().reverse())
}

export async function reverseVideo(
  file: File,
  onProgress?: Progress,
  signal?: AbortSignal,
): Promise<OutputFile> {
  tooLarge(file)
  const capability = await probeCapability()
  if (!capability.ok) throw new VideoEngineError('no-webcodecs', capability.reason!)

  const mediabunny = await import('mediabunny')
  const {
    AudioSample,
    AudioSampleSink,
    AudioSampleSource,
    BufferTarget,
    CanvasSink,
    Mp4OutputFormat,
    Output,
    QUALITY_HIGH,
    VideoSample,
    VideoSampleSource,
    WebMOutputFormat,
    canEncodeAudio,
    canEncodeVideo,
  } = mediabunny

  const { input, track } = await openVideoTrack(file)
  const start = Math.max(0, await track.getFirstTimestamp())
  const end = await input.computeDuration()
  const refusal = reverseRefusal(end - start)
  if (refusal) throw new VideoEngineError('too-large', refusal)

  const size = reverseSize({
    width: await track.getDisplayWidth(),
    height: await track.getDisplayHeight(),
  })
  const stats = await track.computePacketStats(120)
  const fps = stats.averagePacketRate || 30

  const container = containerOf(file) ?? 'mp4'
  const videoCodec = defaultVideoCodec(container)
  if (!(await canEncodeVideo(videoCodec, { width: size.width, height: size.height }))) {
    throw new VideoEngineError(
      'unencodable',
      `This browser has no ${videoCodec.toUpperCase()} encoder for a ${size.width}×${size.height} picture.`,
    )
  }

  // the sound is read whole: a minute of stereo is about 23 MB of samples
  const notes: string[] = []
  let sound: { planes: Float32Array[]; rate: number } | undefined
  const audioTrack = await input.getPrimaryAudioTrack()
  if (audioTrack) {
    const audioCodec = defaultAudioCodec(container)
    const rate = await audioTrack.getSampleRate()
    const channels = await audioTrack.getNumberOfChannels()
    if (!(await audioTrack.canDecode())) {
      notes.push('sound dropped: this browser cannot decode it')
    } else if (
      !(await canEncodeAudio(audioCodec, { numberOfChannels: channels, sampleRate: rate }))
    ) {
      notes.push(`sound dropped: no ${audioCodec.toUpperCase()} encoder here for it`)
    } else {
      onProgress?.(0, 1, 'Reading the sound')
      const total = Math.ceil(end * rate)
      const planes = Array.from({ length: channels }, () => new Float32Array(total))
      for await (const sample of new AudioSampleSink(audioTrack).samples()) {
        if (signal?.aborted) {
          sample.close()
          throw new DOMException('Stopped', 'AbortError')
        }
        const at = Math.round(sample.timestamp * rate)
        readPlanes(sample).forEach((plane, c) => {
          const from = Math.max(0, -at)
          const room = total - at
          if (room > from) planes[c].set(plane.subarray(from, room), Math.max(0, at))
        })
        sample.close()
      }
      sound = { planes: reversePlanes(planes), rate }
    }
  }

  const output = new Output({
    format: container === 'mp4' ? new Mp4OutputFormat() : new WebMOutputFormat(),
    target: new BufferTarget(),
  })
  const videoSource = new VideoSampleSource({ codec: videoCodec, quality: QUALITY_HIGH })
  output.addVideoTrack(videoSource, { frameRate: Math.round(fps) || undefined })
  const audioSource = sound
    ? new AudioSampleSource({ codec: defaultAudioCodec(container), quality: QUALITY_HIGH })
    : undefined
  if (audioSource) output.addAudioTrack(audioSource)

  await output.start()

  // sound goes in alongside the picture so the muxer never waits on one track
  let soundAt = 0
  const feedSoundTo = async (seconds: number) => {
    if (!sound || !audioSource) return
    const length = sound.planes[0].length
    const until = Math.min(length, Math.round(seconds * sound.rate))
    const chunk = 4096
    while (soundAt < until) {
      const next = Math.min(until, soundAt + chunk)
      const sample = new AudioSample({
        data: concatPlanes(sound.planes.map((plane) => plane.subarray(soundAt, next))),
        format: 'f32-planar',
        numberOfChannels: sound.planes.length,
        sampleRate: sound.rate,
        timestamp: soundAt / sound.rate,
      })
      await audioSource.add(sample)
      sample.close()
      soundAt = next
    }
  }

  const sink = new CanvasSink(track, {
    width: size.width,
    height: size.height,
    fit: 'fill',
    poolSize: 0,
  })
  const windows = reverseWindows(start, end, fps, size)
  // a frame straddling a window edge is yielded by both; it is written once
  const written = new Set<number>()
  let frames = 0

  try {
    for (const [index, [a, b]] of windows.entries()) {
      const held: { canvas: HTMLCanvasElement | OffscreenCanvas; time: number; length: number }[] =
        []
      for await (const frame of sink.canvases(a, b)) {
        if (signal?.aborted) throw new DOMException('Stopped', 'AbortError')
        const key = Math.round(frame.timestamp * 1e6)
        if (written.has(key) || frame.timestamp >= b) continue
        written.add(key)
        held.push({ canvas: frame.canvas, time: frame.timestamp, length: frame.duration })
      }

      for (const frame of held.reverse()) {
        const time = Math.max(0, end - (frame.time + frame.length))
        const sample = new VideoSample(frame.canvas, { timestamp: time, duration: frame.length })
        await videoSource.add(sample)
        sample.close()
        frames++
        await feedSoundTo(time + frame.length)
      }

      onProgress?.(
        index + 1,
        windows.length,
        `${Math.round(((index + 1) / windows.length) * 100)}% reversed`,
      )
      // yield so the stop button and progress bar keep up
      await new Promise((resolve) => setTimeout(resolve, 0))
    }

    if (!frames)
      throw new VideoEngineError('undecodable', 'No frames could be read from this clip.')
    await feedSoundTo(Infinity)
    videoSource.close()
    audioSource?.close()
    await output.finalize()
  } catch (err) {
    await output.cancel().catch(() => undefined)
    throw err
  }

  const buffer = output.target.buffer
  if (!buffer) throw new VideoEngineError('unencodable', 'The reversed video came back empty')
  if (size.scaled) notes.unshift(`scaled to ${size.width}×${size.height}`)

  return {
    file: new File([buffer], `${baseName(file.name)}-reversed.${CONTAINERS[container].extension}`, {
      type: CONTAINERS[container].mime,
    }),
    sourceName: file.name,
    sourceSize: file.size,
    width: size.width,
    height: size.height,
    note: `${frames} frames${sound ? ', sound reversed' : ''}`,
    warning: notes.find((n) => n.startsWith('sound dropped')),
  }
}

// ─── shared ──────────────────────────────────────────────────────────────────

interface Finished {
  blob: Blob
  dropped: string[]
  name: string
  note: string
  width?: number
  height?: number
}

/** What the picture track of the source spends, read from its packets. */
interface SourceVideo extends Size {
  fps: number
  /** bits a second of the picture alone; 0 when the file does not say */
  bps: number
}

/** One file through the engine, with the same progress wording as the others. */
async function single(
  file: File,
  onProgress: Progress | undefined,
  work: (onFraction: (fraction: number) => void, source: SourceVideo) => Promise<Finished>,
): Promise<OutputFile> {
  onProgress?.(0, 1, `Reading ${file.name}`)
  tooLarge(file)
  // the engine would happily pass the sound of a picture-less file through
  const { track } = await openVideoTrack(file)
  const stats = await track.computePacketStats()
  const source: SourceVideo = {
    width: await track.getDisplayWidth(),
    height: await track.getDisplayHeight(),
    fps: stats.averagePacketRate || 30,
    bps: stats.averageBitrate,
  }
  const done = await work(
    (fraction) => onProgress?.(fraction, 1, `${file.name} · ${Math.round(fraction * 100)}%`),
    source,
  )
  onProgress?.(1, 1, 'Done')
  return {
    file: new File([done.blob], done.name, { type: done.blob.type }),
    sourceName: file.name,
    sourceSize: file.size,
    width: done.width,
    height: done.height,
    note: done.note,
    warning: done.dropped.length ? done.dropped.join('; ') : undefined,
  }
}
