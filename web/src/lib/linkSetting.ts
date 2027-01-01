/**
 * A number from the address, such as the 50 in ?kb=50, as the text a field
 * holds. Anything that is not a plain number within bounds is as good as none:
 * an address can be typed by anybody.
 */
export function linkNumber(
  search: string,
  name: string,
  [least, most]: [number, number],
): string | undefined {
  const given = new URLSearchParams(search).get(name) ?? ''
  if (!/^\d{1,7}(\.\d{1,2})?$/.test(given)) return undefined
  const value = Number(given)
  return value >= least && value <= most ? String(value) : undefined
}

/** A width and a height in centimetres, as in ?cm=3.5x4.5. */
export function linkSize(search: string): { width: string; height: string } | undefined {
  const [width, height, ...rest] = (new URLSearchParams(search).get('cm') ?? '').split('x')
  if (!height || rest.length) return undefined
  const side = (given: string) => linkNumber(`?v=${encodeURIComponent(given)}`, 'v', [0.5, 100])
  const [w, h] = [side(width), side(height)]
  return w && h ? { width: w, height: h } : undefined
}
