export const SLOWEST = 20
export const FASTEST = 300

/** Names for speeds that musicians use; each reaches up to the next. */
const NAMES: [below: number, name: string][] = [
  [40, 'Grave'],
  [60, 'Largo'],
  [66, 'Larghetto'],
  [76, 'Adagio'],
  [108, 'Andante'],
  [120, 'Moderato'],
  [168, 'Allegro'],
  [200, 'Presto'],
  [Infinity, 'Prestissimo'],
]
export const tempoName = (bpm: number) => NAMES.find(([below]) => bpm < below)![1]

/**
 * The speed of taps, from the last few of them. A pause of two seconds or more
 * starts anew. The middle of the gaps counts, so that one slip does no harm.
 */
export function tapSpeed(taps: number[]): number | undefined {
  const gaps: number[] = []
  for (let i = taps.length - 1; i > 0 && gaps.length < 8; i--) {
    const gap = taps[i] - taps[i - 1]
    if (gap > 60_000 / SLOWEST) break
    gaps.push(gap)
  }
  if (!gaps.length) return undefined
  gaps.sort((a, b) => a - b)
  const middle = gaps.length >> 1
  const gap = gaps.length % 2 ? gaps[middle] : (gaps[middle - 1] + gaps[middle]) / 2
  return Math.min(FASTEST, Math.max(SLOWEST, Math.round(60_000 / gap)))
}

export type BeatSound = 'strong' | 'plain' | 'off'

export interface Tick {
  /** seconds */
  at: number
  beat: number
  sound: BeatSound | 'between'
}

export interface BeatPlan {
  bpm: number
  beats: BeatSound[]
  /** clicks to a beat */
  parts: number
}

/** The clicks between two times. Counted from the start, so that small errors never add up. */
export function ticksBetween(plan: BeatPlan, from: number, to: number): Tick[] {
  const step = 60 / plan.bpm / plan.parts
  const out: Tick[] = []
  for (let i = Math.max(0, Math.ceil(from / step - 1e-9)); i * step < to - 1e-9; i++) {
    const beat = Math.floor(i / plan.parts) % plan.beats.length
    out.push({ at: i * step, beat, sound: i % plan.parts ? 'between' : plan.beats[beat] })
  }
  return out
}

export interface Given {
  /** seconds, on the clock everything is counted on */
  at: number
  beat: number
}

/**
 * When a new plan has to have begun so that it follows on from the beats that
 * are already out: the next one comes one new step after the last, or now when
 * that has passed. `from` is where to go on from, counted from there.
 */
export function goOn(
  last: Given | undefined,
  plan: BeatPlan,
  now: number,
): { began: number; from: number } {
  const step = 60 / plan.bpm
  const next = last ? (last.beat + 1) % plan.beats.length : 0
  const at = last ? Math.max(now, last.at + step) : now
  const began = at - next * step
  // clicks between the last beat and the next still have their places, if they are not over
  const from = last && plan.parts > 1 && at > now ? Math.max(0, now - began) : next * step
  // before the first beat of a bar is the end of the one before
  if (last && next === 0 && from < next * step + 1e-9 && at > now && plan.parts > 1) {
    const bar = plan.beats.length * step
    return { began: began - bar, from: now - (began - bar) }
  }
  return { began, from }
}
