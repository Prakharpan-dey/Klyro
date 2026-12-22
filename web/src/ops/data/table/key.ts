/**
 * Cells as the key of a Map or Set.
 *
 * Chrome keeps text such as "17" in a form of its own, and a Map that has met
 * some of it takes fifteen times as long over any other text from then on. An
 * ID in the first column is all it takes. One letter in front and every key is
 * plain text. Cells are kept apart by a character none of them can hold.
 */
export const keyOf = (...cells: string[]): string => `_${cells.join('\0')}`

/** The cell a one-cell key was made from. */
export const cellOf = (key: string): string => key.slice(1)
