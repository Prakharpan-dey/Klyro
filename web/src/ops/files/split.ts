/**
 * Cutting a file into numbered parts and putting them back.
 *
 * Parts are named `name.001`, `name.002` … the way 7-Zip, HJSplit and `split
 * -d` do, so parts cut here join elsewhere and the other way round. Both ways
 * work on Blob slices, which the browser hands out without copying: splitting
 * a 4 GB file costs almost no memory until a part is saved.
 */

export type SplitPlan = { by: 'size'; bytes: number } | { by: 'count'; parts: number }

/** past this, a typo like "1 KB" on a large file would produce a wall of downloads */
export const MAX_PARTS = 9999

export function partSize(total: number, plan: SplitPlan): number {
  if (plan.by === 'size') return Math.max(1, Math.floor(plan.bytes))
  return Math.max(1, Math.ceil(total / Math.max(1, Math.floor(plan.parts))))
}

export function splitFile(file: Blob, name: string, plan: SplitPlan): File[] {
  if (!file.size) throw new Error(`${name} is empty; there is nothing to split.`)
  if (plan.by === 'size' && !(plan.bytes >= 1)) throw new Error('Pick a part size above zero.')
  if (plan.by === 'count' && !(plan.parts >= 2)) throw new Error('Split into at least two parts.')

  const size = partSize(file.size, plan)
  const count = Math.ceil(file.size / size)
  if (count > MAX_PARTS) {
    throw new Error(`That makes ${count} parts. Pick a larger part size, up to ${MAX_PARTS} parts.`)
  }
  if (count < 2) throw new Error(`${name} already fits in one part of that size.`)

  const digits = Math.max(3, String(count).length)
  return Array.from({ length: count }, (_, i) => {
    const suffix = String(i + 1).padStart(digits, '0')
    return new File([file.slice(i * size, (i + 1) * size)], `${name}.${suffix}`, {
      type: 'application/octet-stream',
    })
  })
}

export interface PartName {
  base: string
  index: number
}

export function parsePartName(name: string): PartName | undefined {
  const match = /^(.+)\.(\d{3,})$/.exec(name)
  if (!match) return undefined
  return { base: match[1], index: Number(match[2]) }
}

export interface JoinResult {
  file: File
  /** part numbers absent between 1 and the highest one present */
  missing: number[]
}

export function joinParts(parts: File[]): JoinResult {
  if (!parts.length) throw new Error('Add the numbered parts to join.')
  const parsed = parts.map((file) => ({ file, part: parsePartName(file.name) }))

  const unnamed = parsed.find((p) => !p.part)
  if (unnamed) {
    throw new Error(
      `${unnamed.file.name} does not end in a part number like .001, so its place in the order is unknown.`,
    )
  }

  const bases = new Set(parsed.map((p) => p.part!.base))
  if (bases.size > 1) {
    throw new Error(`These parts belong to different files: ${[...bases].join(', ')}.`)
  }

  const sorted = parsed.sort((a, b) => a.part!.index - b.part!.index)
  for (let i = 1; i < sorted.length; i++) {
    if (sorted[i].part!.index === sorted[i - 1].part!.index) {
      throw new Error(`Part ${sorted[i].part!.index} was added twice.`)
    }
  }

  const present = new Set(sorted.map((p) => p.part!.index))
  const highest = sorted[sorted.length - 1].part!.index
  const missing: number[] = []
  for (let i = 1; i <= highest; i++) if (!present.has(i)) missing.push(i)

  const file = new File(
    sorted.map((p) => p.file),
    [...bases][0],
    { type: 'application/octet-stream' },
  )
  return { file, missing }
}

/** "3, 5 and 9" or "3 to 40" when the list is long. */
export function describeMissing(missing: number[]): string {
  if (missing.length <= 5) {
    return missing.length === 1
      ? `part ${missing[0]}`
      : `parts ${missing.slice(0, -1).join(', ')} and ${missing[missing.length - 1]}`
  }
  return `${missing.length} parts, from ${missing[0]} to ${missing[missing.length - 1]}`
}
