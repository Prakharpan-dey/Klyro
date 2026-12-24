export interface Onset {
  /** the sample where it begins */
  at: number
  /** how much louder than what was before */
  jump: number
}

/** Places where a sound sets in at once: drums, clicks, plucked strings, a "t" or "k". */
export function findOnsets(channel: Float32Array, sampleRate: number): Onset[] {
  const size = Math.max(8, Math.round(sampleRate / 200))
  const count = Math.floor(channel.length / size)
  const loud = new Float32Array(count)
  let most = 0
  for (let i = 0; i < count; i++) {
    let sum = 0
    for (let k = i * size; k < (i + 1) * size; k++) sum += channel[k] * channel[k]
    loud[i] = sum / size
    if (loud[i] > most) most = loud[i]
  }
  const out: Onset[] = []
  // what nobody hears beside the loudest is left alone
  const floor = most * 1e-4
  let quietUntil = 0
  for (let i = 0; i < count; i++) {
    if (i < quietUntil || loud[i] < most * 3e-3) continue
    let before = floor
    for (let k = Math.max(0, i - 6); k < i; k++) before += loud[k] / 6
    const jump = loud[i] / before
    if (jump < 10) continue
    // to the very place within these five thousandths of a second
    const from = i * size
    let peak = 0
    for (let k = from; k < from + size; k++) peak = Math.max(peak, Math.abs(channel[k]))
    let at = from
    while (Math.abs(channel[at]) < peak * 0.25) at++
    out.push({ at: Math.max(0, at - Math.round(sampleRate / 1000)), jump })
    quietUntil = i + 4
  }
  return out
}
