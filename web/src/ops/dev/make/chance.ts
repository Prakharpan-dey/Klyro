/** Even odds from the browser's own secure source, for anything meant to be secret. */

/** A whole number from 0 up to, not including, `below`. */
export function pick(below: number): number {
  // the few values at the top that would favour small numbers are drawn again
  const limit = 2 ** 32 - (2 ** 32 % below)
  const draw = new Uint32Array(1)
  do crypto.getRandomValues(draw)
  while (draw[0] >= limit)
  return draw[0] % below
}

export const pickFrom = <T>(items: ArrayLike<T>): T => items[pick(items.length)]

export function shuffle<T>(items: T[]): T[] {
  for (let i = items.length - 1; i > 0; i--) {
    const j = pick(i + 1)
    ;[items[i], items[j]] = [items[j], items[i]]
  }
  return items
}

export function randomBytes(size: number): Uint8Array {
  const out = new Uint8Array(size)
  // the browser hands out 64 KB at a time
  for (let i = 0; i < size; i += 65536) crypto.getRandomValues(out.subarray(i, i + 65536))
  return out
}
