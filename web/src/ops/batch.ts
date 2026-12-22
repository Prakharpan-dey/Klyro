import type { OutputFile } from './types'

/**
 * The end of a batch where every file ran on its own.
 *
 * One unreadable file used to sink the whole batch: Promise.all rejected and
 * the good files' work was thrown away, with an error that did not even say
 * which file it was. Now the good results are kept and the bad ones are named
 * in a warning on the first result. Only when nothing worked does it throw.
 *
 * Output names are also made unique (pic.bmp and pic.avif both converting to
 * pic.webp would otherwise save over each other one by one).
 */
export function keepGood<T extends OutputFile>(
  files: File[],
  results: PromiseSettledResult<T>[],
): T[] {
  const good: T[] = []
  const failed: string[] = []
  results.forEach((r, i) => {
    if (r.status === 'fulfilled') good.push(r.value)
    else {
      const reason = r.reason instanceof Error ? r.reason.message : String(r.reason)
      const name = files[i]?.name ?? `file ${i + 1}`
      // some reasons already begin with the file's name
      failed.push(reason.startsWith(name) ? reason : `${name}: ${reason}`)
    }
  })

  if (!good.length) {
    // the same reason for every file is about the settings, not the files
    const reasons = new Set(
      results.map((r) =>
        r.status === 'rejected' && r.reason instanceof Error ? r.reason.message : r,
      ),
    )
    const [only] = reasons
    if (failed.length > 1 && reasons.size === 1 && typeof only === 'string') {
      throw new Error(`None of the files worked. ${only}`)
    }
    throw new Error(
      failed.length === 1 ? failed[0] : `None of the files worked. ${failed.join(' · ')}`,
    )
  }

  const out = uniqueNames(good)
  if (failed.length) {
    const note = `Skipped ${failed.length === 1 ? 'one file' : `${failed.length} files`}. ${failed.join(' · ')}`
    out[0] = { ...out[0], warning: out[0].warning ? `${out[0].warning} ${note}` : note }
  }
  return out
}

/** keepGood for tools that write several files from each one they are given. */
export function keepGoodLists(
  files: File[],
  settled: PromiseSettledResult<OutputFile[]>[],
): OutputFile[] {
  const owners: File[] = []
  const flat: PromiseSettledResult<OutputFile>[] = []
  settled.forEach((result, i) => {
    const each =
      result.status === 'rejected'
        ? [result]
        : result.value.map((value) => ({ status: 'fulfilled' as const, value }))
    for (const one of each) {
      owners.push(files[i])
      flat.push(one)
    }
  })
  return keepGood(owners, flat)
}

/**
 * Runs a task on one file after another, so only one is in memory at a time.
 * A file that fails is skipped and named; stopping the run still stops it all.
 */
export async function eachFile(
  files: File[],
  task: (file: File, index: number) => Promise<OutputFile | OutputFile[]>,
  signal?: AbortSignal,
): Promise<OutputFile[]> {
  const settled: PromiseSettledResult<OutputFile[]>[] = []
  for (const [i, file] of files.entries()) {
    try {
      const made = await task(file, i)
      settled.push({ status: 'fulfilled', value: Array.isArray(made) ? made : [made] })
    } catch (reason) {
      if (signal?.aborted) throw reason
      settled.push({ status: 'rejected', reason })
    }
  }
  return keepGoodLists(files, settled)
}

/** "pic.webp", "pic.webp" → "pic.webp", "pic (2).webp". */
export function uniqueNames<T extends OutputFile>(outputs: T[]): T[] {
  const seen = new Map<string, number>()
  return outputs.map((o) => {
    const name = o.file.name
    const key = name.toLowerCase()
    const count = (seen.get(key) ?? 0) + 1
    seen.set(key, count)
    if (count === 1) return o
    const dot = name.lastIndexOf('.')
    const renamed =
      dot > 0 ? `${name.slice(0, dot)} (${count})${name.slice(dot)}` : `${name} (${count})`
    seen.set(renamed.toLowerCase(), 1)
    return { ...o, file: new File([o.file], renamed, { type: o.file.type }) }
  })
}
