/**
 * Reading the times people type: "90", "1:30", "1:30.5", "1:02:03". Anything
 * else is reported back rather than guessed at.
 */
export function parseTime(text: string): number {
  const value = text.trim()
  if (!/^\d+(:\d{1,2}){0,2}(\.\d+)?$/.test(value)) return NaN
  const [whole, fraction = ''] = value.split('.')
  const parts = whole.split(':').map(Number)
  // after the first field, minutes and seconds only go to 59
  if (parts.slice(1).some((p) => p > 59)) return NaN
  const seconds = parts.reduce((total, part) => total * 60 + part, 0)
  return seconds + (fraction ? Number(`0.${fraction}`) : 0)
}

export interface ParsedTimes {
  /** in seconds, ascending, no repeats */
  times: number[]
  /** what could not be read, as typed */
  bad: string[]
}

/** A list of times separated by commas, spaces or new lines. */
export function parseTimes(text: string): ParsedTimes {
  const times = new Set<number>()
  const bad: string[] = []
  for (const token of text.split(/[\s,;]+/).filter(Boolean)) {
    const t = parseTime(token)
    if (Number.isNaN(t)) bad.push(token)
    else times.add(t)
  }
  return { times: [...times].sort((a, b) => a - b), bad }
}

/** Shorter than this, a part is a click rather than something to listen to. */
export const MIN_PART_SECONDS = 0.1

/**
 * Where to cut a clip of `duration` seconds. Points outside the clip, or so
 * close to a neighbour that a part would be a fraction of a second, are dropped.
 */
export function cleanCuts(points: number[], duration: number): number[] {
  const cuts: number[] = []
  for (const p of [...points].sort((a, b) => a - b)) {
    const previous = cuts[cuts.length - 1] ?? 0
    if (p - previous >= MIN_PART_SECONDS && duration - p >= MIN_PART_SECONDS) cuts.push(p)
  }
  return cuts
}

/** Cut points every `every` seconds. */
export function everyCuts(duration: number, every: number): number[] {
  if (!(every > 0)) return []
  const points: number[] = []
  // rounded, so 0.1 × 3 is 0.3 and not 0.30000000000000004
  for (let i = 1; i * every < duration; i++) points.push(Math.round(i * every * 1000) / 1000)
  return cleanCuts(points, duration)
}

/** The [start, end] of each part, for cuts made with `cleanCuts`. */
export function partsOf(cuts: number[], duration: number): { start: number; end: number }[] {
  const edges = [0, ...cuts, duration]
  return edges.slice(1).map((end, i) => ({ start: edges[i], end }))
}
