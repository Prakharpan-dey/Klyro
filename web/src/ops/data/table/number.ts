/**
 * A cell as a number, only when writing that number gives back exactly what
 * was there. `00123`, `+44 20 7946`, `1e5`, `12.50` and a 20-digit order
 * number all come back undefined: as numbers they would read differently.
 */
export function exactNumber(cell: string): number | undefined {
  if (!/^-?(0|[1-9]\d*)(\.\d+)?$/.test(cell)) return undefined
  const value = Number(cell)
  return String(value) === cell ? value : undefined
}
