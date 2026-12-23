/** A whole number out of a box, or nothing when it is not one between the two. */
export function numberIn(text: string, low: number, high: number): number | undefined {
  const value = Number(text)
  return text.trim() && Number.isInteger(value) && value >= low && value <= high ? value : undefined
}
