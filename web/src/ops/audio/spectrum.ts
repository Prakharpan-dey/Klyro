import type { Raster } from '../image/engine/pixels'
import { frameCount, type Pcm } from './types'

/** Fast Fourier transform in place; the length has to be a power of two. */
export function fft(real: Float32Array, imaginary: Float32Array) {
  const n = real.length
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1
    for (; j & bit; bit >>= 1) j ^= bit
    j ^= bit
    if (i < j) {
      ;[real[i], real[j]] = [real[j], real[i]]
      ;[imaginary[i], imaginary[j]] = [imaginary[j], imaginary[i]]
    }
  }
  for (let size = 2; size <= n; size <<= 1) {
    const half = size >> 1
    const turn = (-2 * Math.PI) / size
    for (let k = 0; k < half; k++) {
      const [cos, sin] = [Math.cos(turn * k), Math.sin(turn * k)]
      for (let i = k; i < n; i += size) {
        const j = i + half
        const re = real[j] * cos - imaginary[j] * sin
        const im = real[j] * sin + imaginary[j] * cos
        real[j] = real[i] - re
        imaginary[j] = imaginary[i] - im
        real[i] += re
        imaginary[i] += im
      }
    }
  }
}

export type SpectrumColours = 'fire' | 'ice' | 'grey' | 'print'

export interface SpectrumImage {
  width: number
  height: number
  /** octaves get the same room each, as an ear hears them */
  log: boolean
  /** the highest frequency shown; 0 for all there is */
  top: number
  /** decibels below the loudest that still show */
  range: number
  colours: SpectrumColours
}

const STOPS: Record<SpectrumColours, [number, number, number][]> = {
  fire: [
    [4, 6, 14],
    [66, 16, 92],
    [170, 42, 80],
    [240, 110, 34],
    [252, 232, 150],
  ],
  ice: [
    [4, 7, 13],
    [16, 52, 110],
    [32, 122, 190],
    [92, 200, 226],
    [236, 252, 255],
  ],
  grey: [
    [0, 0, 0],
    [255, 255, 255],
  ],
  // little ink on paper
  print: [
    [255, 255, 255],
    [0, 0, 0],
  ],
}

/** 256 colours from the quietest to the loudest. */
export function colourTable(colours: SpectrumColours): Uint8ClampedArray {
  const stops = STOPS[colours]
  const out = new Uint8ClampedArray(256 * 3)
  for (let i = 0; i < 256; i++) {
    const at = (i / 255) * (stops.length - 1)
    const low = Math.min(stops.length - 2, Math.floor(at))
    for (let c = 0; c < 3; c++) {
      out[i * 3 + c] = stops[low][c] + (stops[low + 1][c] - stops[low][c]) * (at - low)
    }
  }
  return out
}

/** Below this the ear hears next to nothing, and on a scale of octaves it would take half the picture. */
export const LOWEST = 40

export const topOf = (pcm: Pcm, { top }: SpectrumImage) =>
  Math.min(pcm.sampleRate / 2, top || Infinity)

/** The frequency at a place from 0, the bottom, to 1, the top. */
export function frequencyAt(place: number, top: number, log: boolean): number {
  return log ? LOWEST * (top / LOWEST) ** place : place * top
}

const pause = () => new Promise<void>((done) => setTimeout(done, 0))

/** Time from left to right, frequency from the bottom up, and loudness as colour. */
export async function drawSpectrum(
  pcm: Pcm,
  image: SpectrumImage,
  options: { signal?: AbortSignal; onFraction?: (fraction: number) => void } = {},
): Promise<Raster> {
  const { width, height, log, range } = image
  const total = frameCount(pcm)
  // about a twentieth of a second: short enough to see a beat, long enough to tell notes apart
  const size = 2 ** Math.round(Math.log2(pcm.sampleRate * 0.046))
  const window = Float32Array.from(
    { length: size },
    (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / size),
  )
  const top = topOf(pcm, image)
  const bins = Float32Array.from({ length: height + 1 }, (_, y) =>
    Math.min(size / 2 - 1, (frequencyAt(y / height, top, log) / pcm.sampleRate) * size),
  )
  const loud = new Float32Array(width * height)
  const [real, imaginary, power] = [
    new Float32Array(size),
    new Float32Array(size),
    new Float32Array(size / 2),
  ]
  let most = 1e-12
  let since = performance.now()
  // a column of a long recording covers many windows; some of them speak for all
  const step = total / width
  const looks = Math.min(4, Math.max(1, Math.ceil(step / size)))
  for (let x = 0; x < width; x++) {
    power.fill(0)
    for (let look = 0; look < looks; look++) {
      const start = Math.round((x + (look + 0.5) / looks) * step - size / 2)
      // two channels go through at once, one of them as the imaginary part; what comes out at
      // a place and at the one opposite to it holds both, and none can cancel the other
      for (let c = 0; c < pcm.channels.length; c += 2) {
        const [one, two] = [pcm.channels[c], pcm.channels[c + 1]]
        real.fill(0)
        imaginary.fill(0)
        for (let i = 0; i < size; i++) {
          const at = start + i
          if (at < 0 || at >= total) continue
          real[i] = one[at] * window[i]
          if (two) imaginary[i] = two[at] * window[i]
        }
        fft(real, imaginary)
        for (let i = 0; i < size / 2; i++) {
          const k = (size - i) % size
          const sum = real[i] ** 2 + imaginary[i] ** 2 + real[k] ** 2 + imaginary[k] ** 2
          power[i] = Math.max(power[i], sum)
        }
      }
    }
    for (let y = 0; y < height; y++) {
      const [from, to] = [bins[y], bins[y + 1]]
      let value = 0
      if (to - from < 1) {
        // fewer frequencies than rows down here, so what is between two is guessed from both
        const at = Math.floor(from)
        value = power[at] * (1 - (from - at)) + (power[at + 1] ?? 0) * (from - at)
      } else for (let i = Math.floor(from); i <= to; i++) value = Math.max(value, power[i])
      loud[(height - 1 - y) * width + x] = value
      if (value > most) most = value
    }
    if (performance.now() - since > 40) {
      options.signal?.throwIfAborted()
      options.onFraction?.(x / width)
      await pause()
      since = performance.now()
    }
  }
  const table = colourTable(image.colours)
  const data = new Uint8ClampedArray(width * height * 4)
  for (let i = 0; i < loud.length; i++) {
    const below = 10 * Math.log10(Math.max(loud[i], 1e-20) / most)
    const at = Math.round(Math.min(1, Math.max(0, 1 + below / range)) * 255) * 3
    data[i * 4] = table[at]
    data[i * 4 + 1] = table[at + 1]
    data[i * 4 + 2] = table[at + 2]
    data[i * 4 + 3] = 255
  }
  return { width, height, data }
}
