import type { ChartData } from './data'

/**
 * Draws a chart as one self-contained SVG, and hands back where everything is
 * so the page can answer the pointer. Plain text out, no browser needed.
 */

export type Theme = 'light' | 'dark'

export interface Hit {
  /** where the pointer has to be nearest to, in the drawing's own units */
  x: number
  y: number
  title: string
  rows: { name: string; value: string; color: string }[]
}

export interface Drawing {
  svg: string
  width: number
  height: number
  hits: Hit[]
  /** which way the pointer is measured: along, down, or both */
  seek: 'x' | 'y' | 'both'
  plot: { left: number; top: number; right: number; bottom: number }
}

/**
 * Eight colours in an order that keeps neighbours apart for colour-blind
 * readers, checked for each background. The order is what makes them safe, so
 * series take them from the start and never go round again.
 */
const SERIES: Record<Theme, string[]> = {
  light: ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2', '#ec4647'],
  dark: ['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b', '#0aac23', '#9887ef', '#eb6263'],
}
const INK: Record<
  Theme,
  { surface: string; text: string; dim: string; grid: string; axis: string }
> = {
  light: { surface: '#ffffff', text: '#191919', dim: '#5f6368', grid: '#e9ebee', axis: '#b9bec5' },
  dark: { surface: '#0a1220', text: '#dce9f7', dim: '#8fa9c6', grid: '#16263b', axis: '#326ea6' },
}

const FONT = "'IBM Plex Sans', system-ui, 'Segoe UI', Roboto, Arial, sans-serif"
const SMALL = 12

const escape = (text: string) =>
  text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    // oxlint-disable-next-line no-control-regex -- XML does not allow these
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')

/** Roughly how wide text comes out; letters outside Latin take about twice the room. */
function widthOf(text: string, size = SMALL): number {
  let units = 0
  for (const char of text)
    units += char.codePointAt(0)! > 0x2e7f ? 1.05 : /[il.,:;'| ]/.test(char) ? 0.32 : 0.6
  return units * size
}

function fit(text: string, room: number, size = SMALL): string {
  // room measured from the text itself can come back a hair short of it
  room += 0.5
  if (widthOf(text, size) <= room) return text
  const chars = [...text]
  while (chars.length > 1 && widthOf(`${chars.join('')}…`, size) > room) chars.pop()
  return `${chars.join('').trimEnd()}…`
}

/** Clean steps of 1, 2 or 5 that cover a range. */
export function ticks(low: number, high: number, about: number): number[] {
  if (low === high) return low === 0 ? [0, 1] : low > 0 ? [0, low] : [low, 0]
  const raw = (high - low) / about
  const power = 10 ** Math.floor(Math.log10(raw))
  const step = [1, 2, 5, 10].map((n) => n * power).find((n) => n >= raw * 0.999)!
  const out: number[] = []
  for (let i = Math.floor(low / step + 1e-9); i <= Math.ceil(high / step - 1e-9); i++) {
    out.push(Number((i * step).toPrecision(12)))
  }
  return out
}

const exact = new Intl.NumberFormat('en', { maximumSignificantDigits: 15 })
const bare = new Intl.NumberFormat('en', { useGrouping: false, maximumSignificantDigits: 15 })

/**
 * 1,000 in full, but 20K once an axis reaches ten thousand, with as many
 * decimals as it takes to tell the numbers apart.
 */
function axisNumbers(values: number[]): (value: number) => string {
  const most = Math.max(...values.map(Math.abs))
  if (most < 10_000) return (value) => exact.format(value)
  const different = new Set(values).size
  for (const maximumFractionDigits of [1, 2, 3]) {
    const compact = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits })
    if (new Set(values.map((value) => compact.format(value))).size === different) {
      return (value) => compact.format(value)
    }
  }
  return (value) => exact.format(value)
}

/** Whole numbers around the present are years, and nobody writes 1,990. */
function placeNumbers(steps: number[]): (value: number) => string {
  const years = steps.every((step) => step >= 1500 && step <= 2200)
  return years ? (value) => bare.format(value) : axisNumbers(steps)
}

const round = (n: number) => Math.round(n * 100) / 100

/** A bar with its far end rounded and its foot square on the baseline. */
function bar(
  x: number,
  y: number,
  w: number,
  h: number,
  end: 'up' | 'down' | 'left' | 'right',
  fill: string,
) {
  const r = Math.min(
    4,
    end === 'up' || end === 'down' ? w / 2 : h / 2,
    end === 'up' || end === 'down' ? h : w,
  )
  const [l, t, right, b] = [x, y, x + w, y + h].map(round)
  const d = {
    up: `M${l} ${b}V${round(t + r)}Q${l} ${t} ${round(l + r)} ${t}H${round(right - r)}Q${right} ${t} ${right} ${round(t + r)}V${b}Z`,
    down: `M${l} ${t}V${round(b - r)}Q${l} ${b} ${round(l + r)} ${b}H${round(right - r)}Q${right} ${b} ${right} ${round(b - r)}V${t}Z`,
    right: `M${l} ${t}H${round(right - r)}Q${right} ${t} ${right} ${round(t + r)}V${round(b - r)}Q${right} ${b} ${round(right - r)} ${b}H${l}Z`,
    left: `M${right} ${t}H${round(l + r)}Q${l} ${t} ${l} ${round(t + r)}V${round(b - r)}Q${l} ${b} ${round(l + r)} ${b}H${right}Z`,
  }[end]
  return `<path d="${d}" fill="${fill}"/>`
}

export interface DrawOptions {
  title: string
  theme: Theme
  width?: number
}

export function drawChart(data: ChartData, { title, theme, width = 960 }: DrawOptions): Drawing {
  const ink = INK[theme]
  const colors = SERIES[theme]
  const { kind, labels, series, positions } = data
  const out: string[] = []
  const text = (
    x: number,
    y: number,
    value: string,
    { anchor = 'start', fill = ink.dim, size = SMALL, weight = 400 } = {},
  ) =>
    out.push(
      `<text x="${round(x)}" y="${round(y)}" text-anchor="${anchor}" fill="${fill}" font-size="${size}"${weight === 400 ? '' : ` font-weight="${weight}"`}>${escape(value)}</text>`,
    )

  let top = 24
  if (title) {
    text(24, 38, fit(title, width - 48, 18), { fill: ink.text, size: 18, weight: 600 })
    top = 62
  }

  // one series is named by the axis; more need telling apart
  if (series.length > 1) {
    let x = 24
    for (const [s, { name }] of series.entries()) {
      const label = fit(name, 200)
      const room = widthOf(label) + 34
      if (x + room > width - 24 && x > 24) {
        x = 24
        top += 20
      }
      out.push(
        kind === 'line'
          ? `<path d="M${x} ${top + 2}h14" stroke="${colors[s]}" stroke-width="2.5" stroke-linecap="round"/>`
          : kind === 'scatter'
            ? `<circle cx="${x + 7}" cy="${top + 2}" r="4.5" fill="${colors[s]}"/>`
            : `<rect x="${x + 1}" y="${top - 4}" width="12" height="12" rx="2" fill="${colors[s]}"/>`,
      )
      text(x + 20, top + 6, label, { fill: ink.text })
      x += room
    }
    top += 26
  }

  const finish = (
    height: number,
    hits: Hit[],
    seek: Drawing['seek'],
    plot: Drawing['plot'],
  ): Drawing => ({
    svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" font-family="${escape(FONT)}" role="img" aria-label="${escape(title || `${series.map((s) => s.name).join(', ')} by ${data.xName}`)}"><rect width="${width}" height="${height}" fill="${ink.surface}"/>${out.join('')}</svg>`,
    width,
    height,
    hits,
    seek,
    plot,
  })
  const readout = (i: number) =>
    series.flatMap(({ name, values }, s) =>
      values[i] === null ? [] : [{ name, value: exact.format(values[i]), color: colors[s] }],
    )

  if (kind === 'pie') return pie()

  const numbers = series.flatMap(({ values }) => values.filter((v) => v !== null))
  if (!numbers.length) throw new Error('There are no numbers to draw')
  let low = numbers[0]
  let high = numbers[0]
  for (const value of numbers) {
    if (value < low) low = value
    if (value > high) high = value
  }
  // the length of a bar and the height of a wash are read from zero
  if (kind === 'bar' || kind === 'area') {
    low = Math.min(0, low)
    high = Math.max(0, high)
  }
  const steps = ticks(low, high, 5)
  // a bar reaching the lowest line would write its number over the names below
  if (kind === 'bar' && low < 0 && low - steps[0] < (steps[1] - steps[0]) * 0.4) {
    steps.unshift(Number((2 * steps[0] - steps[1]).toPrecision(12)))
  }
  const [floor, ceiling] = [steps[0], steps.at(-1)!]
  const say = axisNumbers(steps)
  const first = series[0].values.filter((value) => value !== null)
  // the numbers on the bars have to differ where the bars do
  const large = kind === 'bar' ? axisNumbers([...first, ...steps]) : say
  const sayValue = (value: number) =>
    Math.abs(value) < 10_000 ? exact.format(value) : large(value)
  const yName = series.length === 1 ? series[0].name : ''

  // long names, many of them, or groups too tight to stand side by side
  const lying =
    kind === 'bar' &&
    (labels.length > 12 ||
      labels.some((label) => widthOf(label) > 90) ||
      (width - 90) / labels.length < series.length * 10 + 14)
  return lying ? lyingBars() : upright()

  /** Names down the side: room for long ones, and for many. */
  function lyingBars(): Drawing {
    const names =
      24 + Math.min(260, width * 0.35, Math.max(...labels.map((label) => widthOf(label)))) + 10
    // room for the longest number past the end of its bar, on either side
    const single = series.length === 1
    const below = single ? first.filter((value) => value < 0) : []
    const left = names + Math.max(0, ...below.map((value) => widthOf(sayValue(value)) + 6))
    const said = single ? first.map((value) => sayValue(value)) : ['']
    const right = width - 24 - Math.max(20, ...said.map((each) => widthOf(each) + 8))
    const thick = Math.min(24, series.length > 1 ? 14 : 18)
    const band = series.length * (thick + 2) + 12
    if (yName) {
      text(left, top + 4, fit(yName, right - left), { fill: ink.dim })
      top += 16
    }
    const bottom = top + labels.length * band
    const at = (value: number) => left + ((value - floor) / (ceiling - floor)) * (right - left)
    for (const step of steps) {
      out.push(
        `<path d="M${round(at(step))} ${top}V${bottom}" stroke="${step === 0 ? ink.axis : ink.grid}"/>`,
      )
    }
    under(bottom - 2, steps.map(at), steps.map(say), left, right)
    const hits = labels.map((label, i): Hit => {
      const start = top + i * band + 6
      text(names - 10, start + (band - 12) / 2 + 3, fit(label, names - 34), {
        anchor: 'end',
        fill: ink.text,
      })
      series.forEach(({ values }, s) => {
        const value = values[i]
        if (value === null) return
        const [from, to] = [at(0), at(value)].sort((a, b) => a - b)
        const y = start + s * (thick + 2)
        if (to > from)
          out.push(bar(from, y, to - from, thick, value < 0 ? 'left' : 'right', colors[s]))
        // the only number on the bar; with several series they would crowd
        if (series.length === 1) {
          text(value < 0 ? from - 6 : to + 6, y + thick / 2 + 4, sayValue(value), {
            anchor: value < 0 ? 'end' : 'start',
            fill: ink.text,
          })
        }
      })
      return { x: (left + right) / 2, y: start + (band - 12) / 2, title: label, rows: readout(i) }
    })
    return finish(Math.ceil(bottom + 36), hits, 'y', { left, top, right, bottom })
  }

  function upright(): Drawing {
    const height = top + 420
    const left = 24 + Math.max(...steps.map((step) => widthOf(say(step)))) + 10
    const right = width - 28
    const bottom = height - 62
    if (yName) {
      text(24, top + 2, fit(yName, width - 48), { fill: ink.dim })
      top += 24
    }
    const down = (value: number) => bottom - ((value - floor) / (ceiling - floor)) * (bottom - top)
    for (const step of steps) {
      const y = Math.round(down(step)) + 0.5
      out.push(
        `<path d="M${round(left)} ${y}H${right}" stroke="${step === 0 ? ink.axis : ink.grid}"/>`,
      )
      text(left - 10, y + 4, say(step), { anchor: 'end' })
    }
    text((left + right) / 2, height - 12, fit(data.xName, right - left), { anchor: 'middle' })

    if (kind === 'scatter') return dots(height, left, right, bottom, down)
    if (kind === 'bar') return columns(height, left, right, bottom, down)
    return lines(height, left, right, bottom, down)
  }

  /** Writes as many labels as fit side by side, always from the first. */
  function under(bottom: number, places: number[], names: string[], left: number, right: number) {
    let free = -Infinity
    names.forEach((name, i) => {
      const label = fit(name, 120)
      const half = widthOf(label) / 2
      const x = Math.min(Math.max(places[i], left + half - 8), right - half + 8)
      if (x - half < free) return
      text(x, bottom + 20, label, { anchor: 'middle' })
      free = x + half + 14
    })
  }

  function columns(
    height: number,
    left: number,
    right: number,
    bottom: number,
    down: (v: number) => number,
  ) {
    const band = (right - left) / labels.length
    const thick = Math.min(series.length === 1 ? 48 : 24, (band - 12) / series.length - 2)
    const block = series.length * (thick + 2) - 2
    const centers = labels.map((_, i) => left + (i + 0.5) * band)
    const hits = labels.map((label, i): Hit => {
      series.forEach(({ values }, s) => {
        const value = values[i]
        if (value === null) return
        const [y0, y1] = [down(0), down(value)].sort((a, b) => a - b)
        const x = centers[i] - block / 2 + s * (thick + 2)
        if (y1 > y0) out.push(bar(x, y0, thick, y1 - y0, value < 0 ? 'down' : 'up', colors[s]))
        const written = sayValue(value)
        if (series.length === 1 && widthOf(written) < band - 4) {
          text(centers[i], value < 0 ? y1 + 15 : y0 - 7, written, {
            anchor: 'middle',
            fill: ink.text,
          })
        }
      })
      return { x: centers[i], y: (top + bottom) / 2, title: label, rows: readout(i) }
    })
    under(bottom, centers, labels, left, right)
    return finish(height, hits, 'x', { left, top, right, bottom })
  }

  /** Where things stand along the bottom: by their value when they have one, else evenly. */
  function along(left: number, right: number): number[] {
    const [from, to] = positions?.length
      ? [Math.min(...ends(positions)), Math.max(...ends(positions))]
      : [0, Math.max(1, labels.length - 1)]
    const span = to - from
    return labels.map((_, i) =>
      span ? left + (((positions?.[i] ?? i) - from) / span) * (right - left) : (left + right) / 2,
    )
  }

  function lines(
    height: number,
    left: number,
    right: number,
    bottom: number,
    down: (v: number) => number,
  ) {
    const [from, to] = [left + 8, right - 12]
    const xs = along(from, to)
    series.forEach(({ values }, s) => {
      // a missing value breaks the line; joining over it would invent one
      const runs: number[][] = [[]]
      values.forEach((value, i) => {
        if (value === null) runs.push([])
        else runs.at(-1)!.push(i)
      })
      for (const run of runs) {
        if (!run.length) continue
        const path = run.map((i) => `${round(xs[i])} ${round(down(values[i]!))}`).join('L')
        if (kind === 'area') {
          out.push(
            `<path d="M${path}L${round(xs[run.at(-1)!])} ${round(down(0))}L${round(xs[run[0]])} ${round(down(0))}Z" fill="${colors[s]}" fill-opacity="0.12"/>`,
          )
        }
        out.push(
          `<path d="M${path}" fill="none" stroke="${colors[s]}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>`,
        )
        // few points are worth seeing; a lone one would not show at all
        if (labels.length <= 24 || run.length === 1) {
          for (const i of run) {
            out.push(
              `<circle cx="${round(xs[i])}" cy="${round(down(values[i]!))}" r="4" fill="${colors[s]}" stroke="${ink.surface}" stroke-width="2"/>`,
            )
          }
        }
      }
    })
    under(bottom, xs, labels, left, right)
    const hits = labels.map((label, i): Hit => ({
      x: xs[i],
      y: (top + bottom) / 2,
      title: label,
      rows: readout(i),
    }))
    return finish(height, hits, 'x', { left, top, right, bottom })
  }

  function dots(
    height: number,
    left: number,
    right: number,
    bottom: number,
    down: (v: number) => number,
  ) {
    const steps = ticks(...ends(positions!), 7)
    const [from, to] = [steps[0], steps.at(-1)!]
    const across = (value: number) =>
      left + 8 + ((value - from) / (to - from)) * (right - left - 20)
    const say = placeNumbers(steps)
    const years = say(2000) === '2000'
    under(bottom, steps.map(across), steps.map(say), left, right)
    const small = labels.length > 400
    const hits: Hit[] = []
    series.forEach(({ name, values }, s) => {
      values.forEach((value, i) => {
        if (value === null) return
        const [x, y] = [across(positions![i]), down(value)]
        out.push(
          small
            ? `<circle cx="${round(x)}" cy="${round(y)}" r="2.5" fill="${colors[s]}" fill-opacity="0.6"/>`
            : `<circle cx="${round(x)}" cy="${round(y)}" r="4.5" fill="${colors[s]}" stroke="${ink.surface}" stroke-width="1.5"/>`,
        )
        hits.push({
          x,
          y,
          title: `${data.xName}: ${years ? bare.format(positions![i]) : exact.format(positions![i])}`,
          rows: [{ name, value: exact.format(value), color: colors[s] }],
        })
      })
    })
    return finish(height, hits, 'both', { left, top, right, bottom })
  }

  function pie(): Drawing {
    const values = series[0].values.map((value) => value ?? 0)
    const total = values.reduce((sum, value) => sum + value, 0)
    // side by side where there is room, otherwise the names go underneath
    const wide = width >= 640
    const radius = Math.min(150, (width - 60) / 2)
    const [cx, cy] = [wide ? width * 0.32 : width / 2, top + radius + 14]
    const share = new Intl.NumberFormat('en', { style: 'percent', maximumFractionDigits: 1 })
    const height = wide
      ? Math.max(cy + radius + 28, top + values.length * 30 + 40)
      : cy + radius + 40 + values.length * 30
    let angle = -Math.PI / 2
    const point = (a: number, r: number) =>
      `${round(cx + Math.cos(a) * r)} ${round(cy + Math.sin(a) * r)}`
    const lineOne = wide ? cy - (values.length * 30) / 2 + 18 : cy + radius + 40
    const said = values.map((value) => `${share.format(value / total)}  ·  ${exact.format(value)}`)
    const start = wide ? width * 0.32 + radius + 50 : 24
    const numbers = Math.max(...said.map((each) => widthOf(each)))
    // the numbers line up close to the names, as far as there is room
    const end = Math.min(
      width - 24,
      start + 20 + Math.max(...labels.map((label) => widthOf(label))) + 32 + numbers,
    )
    const hits = values.map((value, i): Hit => {
      const next = angle + (value / total) * Math.PI * 2
      const middle = (angle + next) / 2
      const big = next - angle > Math.PI ? 1 : 0
      // the gap between slices is the background showing through, not a line
      out.push(
        values.length === 1
          ? `<circle cx="${cx}" cy="${cy}" r="${radius}" fill="${colors[i]}"/>`
          : `<path d="M${round(cx)} ${cy}L${point(angle, radius)}A${radius} ${radius} 0 ${big} 1 ${point(next, radius)}Z" fill="${colors[i]}" stroke="${ink.surface}" stroke-width="2" stroke-linejoin="round"/>`,
      )
      const y = lineOne + i * 30
      out.push(
        `<rect x="${round(start)}" y="${y - 10}" width="12" height="12" rx="2" fill="${colors[i]}"/>`,
      )
      text(end, y, said[i], { anchor: 'end' })
      text(start + 20, y, fit(labels[i], end - numbers - start - 34), { fill: ink.text })
      angle = next
      return {
        x: cx + Math.cos(middle) * radius * 0.62,
        y: cy + Math.sin(middle) * radius * 0.62,
        title: labels[i],
        rows: [{ name: share.format(value / total), value: exact.format(value), color: colors[i] }],
      }
    })
    return finish(Math.ceil(height), hits, 'both', {
      left: cx - radius,
      top: cy - radius,
      right: cx + radius,
      bottom: cy + radius,
    })
  }
}

/** Smallest and largest, for lists too long to spread into Math.min. */
function ends(values: number[]): [number, number] {
  let low = values[0]
  let high = values[0]
  for (const value of values) {
    if (value < low) low = value
    if (value > high) high = value
  }
  return [low, high]
}
