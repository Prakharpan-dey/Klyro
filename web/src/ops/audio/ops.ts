import { eachFile } from '../batch'
import { baseName } from '../names'
import type { OutputFile, Progress } from '../types'
import { decodeAudio } from './decode'
import {
  concat,
  cut,
  detectSilence,
  fade,
  gain,
  normalize,
  peaks,
  removeSilence,
  reverse,
  slice,
  type SilenceOptions,
} from './edit'
import { encodeImage } from '../image/engine/raster'
import { encodeAudio, FORMATS, formatOfName, type AudioFormat } from './encode'
import { playFaster } from './resample'
import { changeTempo } from './tempo'
import { partsOf } from './time'
import {
  AudioError,
  durationOf,
  formatStamp,
  frameCount,
  MAX_AUDIO_SECONDS,
  type Pcm,
} from './types'
import { drawSpectrum, topOf, type SpectrumImage } from './spectrum'
import { bucketsFor, fitPeaks, waveformPng, waveformSvg, type WaveformImage } from './waveform'

/**
 * One function per tool: decode, edit, encode, and hand back files for the
 * result list. Progress is reported as a fraction of each file, with the
 * encode taking most of it because that is where the time goes.
 */

/** 'same' writes each file back in the format it came in, where that is one we write. */
export type OutputChoice = AudioFormat | 'same'

export interface EncodeChoice {
  format: OutputChoice
  kbps: number
}

export function resolveFormat(name: string, choice: OutputChoice): AudioFormat {
  // anything we cannot write back as itself (FLAC, WebM) goes to WAV, which loses nothing
  return choice === 'same' ? (formatOfName(name) ?? 'wav') : choice
}

function seconds(n: number): string {
  return formatStamp(n)
}

function aborted(signal?: AbortSignal) {
  if (signal?.aborted) throw new DOMException('Stopped', 'AbortError')
}

/** Lets a progress update paint before a long synchronous edit starts. */
const breathe = () => new Promise<void>((resolve) => setTimeout(resolve, 0))

interface Step {
  index: number
  total: number
  progress?: Progress
  signal?: AbortSignal
}

async function read(file: File, step: Step): Promise<Pcm> {
  step.progress?.(step.index, step.total, `Reading ${file.name}`)
  const pcm = await decodeAudio(file)
  aborted(step.signal)
  step.progress?.(step.index + 0.15, step.total, `Working on ${file.name}`)
  await breathe()
  return pcm
}

async function write(
  pcm: Pcm,
  source: { name: string; size: number },
  name: string,
  choice: EncodeChoice,
  step: Step,
  extra: { note?: string; warning?: string } = {},
): Promise<OutputFile> {
  const format = resolveFormat(source.name, choice.format)
  const spec = FORMATS[format]
  let kbps = choice.kbps
  const blob = await encodeAudio(pcm, {
    format,
    kbps: choice.kbps,
    onKbps: (written) => (kbps = written),
    signal: step.signal,
    onFraction: (f) =>
      step.progress?.(
        step.index + 0.25 + f * 0.75,
        step.total,
        `Writing ${spec.label} · ${Math.round(f * 100)}%`,
      ),
  })
  const length = seconds(durationOf(pcm))
  return {
    file: new File([blob], `${name}.${spec.extension}`, { type: spec.mime }),
    sourceName: source.name,
    sourceSize: source.size,
    note: [length, spec.lossy ? `${spec.label} ${kbps} kbps` : spec.label, extra.note]
      .filter(Boolean)
      .join(' · '),
    warning:
      [
        spec.lossy && kbps < choice.kbps
          ? `Saved at ${kbps} kbps: this browser's ${spec.label} encoder does not go up to ${choice.kbps}.`
          : '',
        extra.warning,
      ]
        .filter(Boolean)
        .join(' ') || undefined,
  }
}

interface Edited {
  pcm: Pcm
  note?: string
  warning?: string
}

/** The common shape: each file decoded, changed the same way, and saved. */
async function each(
  files: File[],
  choice: EncodeChoice,
  suffix: string,
  progress: Progress | undefined,
  signal: AbortSignal | undefined,
  edit: (pcm: Pcm, file: File) => Edited | Promise<Edited>,
): Promise<OutputFile[]> {
  const results = await eachFile(
    files,
    async (file, index) => {
      const step = { index, total: files.length, progress, signal }
      const pcm = await read(file, step)
      const done = await edit(pcm, file)
      aborted(signal)
      const name = suffix ? `${baseName(file.name)}-${suffix}` : baseName(file.name)
      return write(done.pcm, file, name, choice, step, done)
    },
    signal,
  )
  progress?.(files.length, files.length, 'Done')
  return results
}

export function convertAudio(
  files: File[],
  choice: EncodeChoice,
  progress?: Progress,
  signal?: AbortSignal,
) {
  return each(files, choice, '', progress, signal, (pcm) => ({ pcm }))
}

export interface TrimParams {
  start: number
  end: number
  /** keep the selection, or keep everything but it */
  mode: 'keep' | 'remove'
}

export function trimAudio(
  file: File,
  params: TrimParams,
  choice: EncodeChoice,
  progress?: Progress,
  signal?: AbortSignal,
) {
  return each(
    [file],
    choice,
    params.mode === 'keep' ? 'trimmed' : 'cut',
    progress,
    signal,
    (pcm) => {
      const out =
        params.mode === 'keep'
          ? slice(pcm, params.start, params.end)
          : cut(pcm, params.start, params.end)
      if (durationOf(out) < 0.05)
        throw new AudioError('That leaves less than a twentieth of a second.')
      return {
        pcm: out,
        note:
          params.mode === 'keep'
            ? `${seconds(params.start)} to ${seconds(params.end)}`
            : `removed ${seconds(params.start)} to ${seconds(params.end)}`,
      }
    },
  )
}

export interface MergeParams {
  crossfade: number
  name: string
}

export async function mergeAudio(
  files: File[],
  params: MergeParams,
  choice: EncodeChoice,
  progress?: Progress,
  signal?: AbortSignal,
): Promise<OutputFile[]> {
  if (files.length < 2) throw new AudioError('Add at least two files to join.')
  // reading is the first half of the bar, writing the second
  const total = files.length * 2
  const clips: Pcm[] = []
  let length = 0
  for (const [index, file] of files.entries()) {
    progress?.(index, total, `Reading ${file.name}`)
    const pcm = await decodeAudio(file)
    aborted(signal)
    length += durationOf(pcm)
    if (length > MAX_AUDIO_SECONDS) {
      throw new AudioError('Joined together these run past two hours, more than a tab can hold.')
    }
    clips.push(pcm)
  }
  progress?.(files.length, total, 'Joining')
  await breathe()
  const joined = concat(clips, params.crossfade)
  aborted(signal)

  const format = resolveFormat(files[0].name, choice.format)
  const size = files.reduce((n, f) => n + f.size, 0)
  const result = await write(
    joined,
    { name: `${files.length} files`, size },
    params.name.trim() || 'joined',
    { ...choice, format },
    {
      index: 0,
      total: 1,
      signal,
      progress: (done, _, label) => progress?.(files.length + done * files.length, total, label),
    },
    {
      note: `${files.length} files${params.crossfade ? `, ${params.crossfade}s crossfades` : ''}`,
    },
  )
  progress?.(total, total, 'Done')
  return [result]
}

export async function splitAudio(
  file: File,
  cuts: number[],
  choice: EncodeChoice,
  progress?: Progress,
  signal?: AbortSignal,
): Promise<OutputFile[]> {
  progress?.(0, 1, `Reading ${file.name}`)
  const pcm = await decodeAudio(file)
  const duration = durationOf(pcm)
  const parts = partsOf(
    cuts.filter((c) => c > 0 && c < duration),
    duration,
  )
  if (parts.length < 2) {
    throw new AudioError(
      'Every cut point is past the end of the file, so there is nothing to split.',
    )
  }

  const format = resolveFormat(file.name, choice.format)
  const spec = FORMATS[format]
  const base = baseName(file.name)
  const width = Math.max(2, String(parts.length).length)
  const { default: JSZip } = await import('jszip')
  const zip = new JSZip()

  for (const [index, part] of parts.entries()) {
    aborted(signal)
    const label = `part ${index + 1} of ${parts.length}`
    progress?.(index / parts.length, 1, `Writing ${label}`)
    const blob = await encodeAudio(slice(pcm, part.start, part.end), {
      format,
      kbps: choice.kbps,
      signal,
      onFraction: (f) => progress?.((index + f) / parts.length, 1, `Writing ${label}`),
    })
    zip.file(`${base}-part-${String(index + 1).padStart(width, '0')}.${spec.extension}`, blob)
  }

  progress?.(1, 1, 'Packing the zip')
  const archive = await zip.generateAsync({ type: 'blob', compression: 'STORE' })
  return [
    {
      file: new File([archive], `${base}-parts.zip`, { type: 'application/zip' }),
      sourceName: file.name,
      sourceSize: file.size,
      note: `${parts.length} parts · ${spec.label}`,
    },
  ]
}

export type VolumeParams = { mode: 'gain'; db: number } | { mode: 'normalize'; peakDb: number }

export function volumeAudio(
  files: File[],
  params: VolumeParams,
  choice: EncodeChoice,
  progress?: Progress,
  signal?: AbortSignal,
) {
  return each(
    files,
    choice,
    params.mode === 'gain' ? 'volume' : 'normalised',
    progress,
    signal,
    (pcm) => {
      if (params.mode === 'normalize') {
        const { pcm: out, appliedDb } = normalize(pcm, params.peakDb)
        return { pcm: out, note: `${appliedDb >= 0 ? '+' : ''}${appliedDb.toFixed(1)} dB` }
      }
      const { pcm: out, clipped } = gain(pcm, params.db)
      const share = clipped / Math.max(1, frameCount(pcm) * pcm.channels.length)
      return {
        pcm: out,
        note: `${params.db >= 0 ? '+' : ''}${params.db.toFixed(1)} dB`,
        warning:
          share > 0.0005
            ? `${(share * 100).toFixed(2)}% of samples hit full scale and were clipped. Try a smaller boost, or normalise instead.`
            : undefined,
      }
    },
  )
}

export function fadeAudio(
  files: File[],
  params: { fadeIn: number; fadeOut: number },
  choice: EncodeChoice,
  progress?: Progress,
  signal?: AbortSignal,
) {
  return each(files, choice, 'faded', progress, signal, (pcm) => ({
    pcm: fade(pcm, params.fadeIn, params.fadeOut),
    note: `in ${params.fadeIn}s, out ${params.fadeOut}s`,
  }))
}

export interface SpeedParams {
  factor: number
  /** semitones up or down, by itself; undefined lets the pitch follow the speed */
  pitch?: number
}

export function speedAudio(
  files: File[],
  { factor, pitch }: SpeedParams,
  choice: EncodeChoice,
  progress?: Progress,
  signal?: AbortSignal,
) {
  const label = `${Number(factor.toFixed(2))}x`
  const turned = pitch ? `${pitch > 0 ? 'up' : 'down'} ${Math.abs(pitch)}` : ''
  const suffix = [factor !== 1 || !turned ? label : '', turned.replace(' ', '')]
    .filter(Boolean)
    .join('-')
  return each(files, choice, suffix, progress, signal, async (pcm, file) => {
    const how = {
      signal,
      onFraction: (f: number) =>
        progress?.(
          files.indexOf(file) + 0.15 + f * 0.1,
          files.length,
          `Working on ${file.name} · ${Math.round(f * 100)}%`,
        ),
    }
    return {
      pcm:
        pitch === undefined
          ? await playFaster(pcm, factor, how)
          : await changeTempo(pcm, factor, pitch, how),
      note: [factor !== 1 ? `${label} speed` : '', turned && `${turned} semitones`]
        .filter(Boolean)
        .join(', '),
    }
  })
}

export function reverseAudio(
  files: File[],
  choice: EncodeChoice,
  progress?: Progress,
  signal?: AbortSignal,
) {
  return each(files, choice, 'reversed', progress, signal, (pcm) => ({ pcm: reverse(pcm) }))
}

export function silenceAudio(
  files: File[],
  params: SilenceOptions & { padSeconds: number },
  choice: EncodeChoice,
  progress?: Progress,
  signal?: AbortSignal,
) {
  return each(files, choice, 'tightened', progress, signal, (pcm) => {
    const found = detectSilence(pcm, params)
    const { pcm: out, removedSeconds, ranges } = removeSilence(pcm, found, params.padSeconds)
    if (!frameCount(out))
      throw new AudioError('This file is silent from start to end at that threshold.')
    const before = durationOf(pcm)
    return {
      pcm: out,
      note: `${removedSeconds.toFixed(1)}s removed from ${ranges.length} gap${ranges.length === 1 ? '' : 's'} (${Math.round((removedSeconds / before) * 100)}%)`,
      warning: ranges.length
        ? undefined
        : 'No silence that long was found, so the file is unchanged. Lower the minimum length or raise the threshold.',
    }
  })
}

export async function spectrumImage(
  file: File,
  image: SpectrumImage,
  progress?: Progress,
  signal?: AbortSignal,
): Promise<OutputFile[]> {
  progress?.(0, 1, `Reading ${file.name}`)
  const pcm = await decodeAudio(file)
  const raster = await drawSpectrum(pcm, image, {
    signal,
    onFraction: (f) => progress?.(0.1 + f * 0.85, 1, 'Drawing'),
  })
  const blob = await encodeImage(raster, 'image/png')
  progress?.(1, 1, 'Done')
  return [
    {
      file: new File([blob], `${baseName(file.name)}-spectrogram.png`, { type: 'image/png' }),
      sourceName: file.name,
      sourceSize: file.size,
      width: raster.width,
      height: raster.height,
      note: `up to ${(topOf(pcm, image) / 1000).toFixed(1)} kHz`,
    },
  ]
}

export async function waveformImage(
  file: File,
  image: WaveformImage,
  format: 'png' | 'svg',
  progress?: Progress,
): Promise<OutputFile[]> {
  progress?.(0, 1, `Reading ${file.name}`)
  const pcm = await decodeAudio(file)
  progress?.(0.6, 1, 'Drawing')
  await breathe()
  const p = fitPeaks(peaks(pcm, bucketsFor(image)))
  const blob =
    format === 'svg'
      ? new Blob([waveformSvg(p, image)], { type: 'image/svg+xml' })
      : await waveformPng(p, image)
  return [
    {
      file: new File([blob], `${baseName(file.name)}-waveform.${format}`, { type: blob.type }),
      sourceName: file.name,
      sourceSize: file.size,
      width: Math.round(image.width),
      height: Math.round(image.height),
      note: image.style === 'bars' ? 'bars' : 'line',
    },
  ]
}

/** For the recorder: a finished take, already decoded, saved as a file. */
export async function saveTake(
  pcm: Pcm,
  name: string,
  choice: { format: AudioFormat; kbps: number },
  progress?: Progress,
  signal?: AbortSignal,
): Promise<OutputFile[]> {
  return [
    await write(pcm, { name, size: 0 }, name, choice, { index: 0, total: 1, progress, signal }),
  ]
}
