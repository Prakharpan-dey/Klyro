import type { Raster } from '../../image/engine/pixels'

/** A small piece of a picture, in pixels to a side. */
const PIECE = 6
/** Edges come out a shade different when a point moves by a thousandth; a whole piece does not. */
const CLEAR = 40

/**
 * How many of a thousand pieces look different. Counted in pieces, since a dot that
 * is gone from a large drawing is few points, and all of them in one place.
 */
export function differentPieces(one: Raster, other: Raster): number {
  if (one.width !== other.width || one.height !== other.height) return 1000
  const { width, height } = one
  let [pieces, different] = [0, 0]
  // half a piece at a time, or a dot could sit where four of them meet
  for (let top = 0; top < height; top += PIECE / 2) {
    for (let left = 0; left < width; left += PIECE / 2) {
      let [sum, count] = [0, 0]
      for (let y = top; y < Math.min(height, top + PIECE); y++) {
        for (let x = left; x < Math.min(width, left + PIECE); x++) {
          const i = (y * width + x) * 4
          const [a, b] = [one.data[i + 3] / 255, other.data[i + 3] / 255]
          let most = Math.abs(a - b) * 255
          // a colour nobody sees makes no difference
          for (let k = 0; k < 3; k++) {
            most = Math.max(most, Math.abs(one.data[i + k] * a - other.data[i + k] * b))
          }
          sum += most
          count++
        }
      }
      pieces++
      if (sum / count > CLEAR) different++
    }
  }
  return (different * 1000) / pieces
}
