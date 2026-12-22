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
