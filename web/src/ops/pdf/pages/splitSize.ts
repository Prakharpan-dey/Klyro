import type { PDFObject } from 'pdf-lib'
import type { OutputFile, Progress } from '@/ops/types'
import { baseName } from '@/ops/names'
import { savePdf } from '../core/load'
import { loadPages } from '../core/margins'
import { pagePicker } from '../core/pagePicker'

/** The same megabyte the sizes on screen are counted in. */
export const MB = 1024 * 1024

export interface SplitSizeOptions {
  /** the most any part may weigh, in bytes */
  limit: number
  onProgress?: Progress
  signal?: AbortSignal
  /** told about each trial save; the search exists to keep these few */
  onSave?: () => void
}

/** Two decimals, rounded up, so a page just over 5 MB never reads as 5.00. */
const overSize = (bytes: number) => `${(Math.ceil((bytes / MB) * 100) / 100).toFixed(2)} MB`

/**
 * Splits into consecutive parts that each stay under a size.
 *
 * What a part weighs is only known once it is saved, because pages share fonts
 * and pictures. So each part starts from a guess, made by adding up what its
 * pages point at, and the guess is corrected by saving for real.
 */
export async function splitBySize(file: File, options: SplitSizeOptions): Promise<OutputFile[]> {
  const { limit, onProgress, signal, onSave } = options
  if (!(limit > 0)) throw new Error('The limit must be more than 0 MB')
  onProgress?.(0, 1, 'Reading')
  const { doc, lib, pages } = await loadPages(file)
  const source = { sourceName: file.name, sourceSize: file.size }
  if (file.size <= limit) {
    return [
      {
        file,
        ...source,
        note: `${pages.length} pp`,
        warning: 'Already within the limit, so it was left as it is.',
      },
    ]
  }

  const { pick, resourcesOf } = await pagePicker(doc, pages)
  const base = baseName(file.name)
  const save = async (from: number, to: number) => {
    signal?.throwIfAborted()
    onSave?.()
    const indices = Array.from({ length: to - from }, (_, i) => from + i)
    return savePdf(await pick(indices), `${base}.pdf`)
  }

  const { PDFArray, PDFDict, PDFRef, PDFStream } = lib
  const pageRefs = new Set<PDFObject>(pages.map((p) => p.ref))
  const costs = new Map<number, Map<PDFObject, number>>()
  /** Everything a page points at, with roughly what it takes up in a file. */
  const costOf = (index: number) => {
    const cached = costs.get(index)
    if (cached) return cached
    const found = new Map<PDFObject, number>()
    const { leaf } = pages[index]
    const resources = lib.PDFName.of('Resources')
    const queue: (PDFObject | undefined)[] = [
      resourcesOf(index) ?? leaf.getInheritableAttribute(resources),
    ]
    for (const [key, value] of leaf.entries()) if (key !== resources) queue.push(value)
    while (queue.length) {
      const object = queue.pop()
      if (object instanceof PDFRef) {
        if (found.has(object) || pageRefs.has(object)) continue
        const value = doc.context.lookup(object)
        // the page tree above leads to every other page
        if (value instanceof lib.PDFPageTree) continue
        found.set(object, value instanceof PDFStream ? value.getContentsSize() + 60 : 40)
        queue.push(value)
      } else if (object instanceof PDFStream) queue.push(...object.dict.values())
      else if (object instanceof PDFDict) queue.push(...object.values())
      else if (object instanceof PDFArray) queue.push(...object.asArray())
    }
    costs.set(index, found)
    return found
  }

  const parts: { file: File; from: number; to: number }[] = []
  const count = pages.length
  /** how far real sizes have been from the guesses so far */
  let correction = 1
  let from = 0

  while (from < count) {
    onProgress?.(from, count, `Page ${from + 1} of ${count}`)
    // guess[k] is the guessed size of a part holding k pages from here
    const guess = [600]
    const counted = new Set<PDFObject>()
    const guessFor = (length: number) => {
      while (guess.length <= length) {
        let size = guess[guess.length - 1] + 100
        for (const [object, bytes] of costOf(from + guess.length - 1)) {
          if (counted.has(object)) continue
          counted.add(object)
          size += bytes
        }
        guess.push(size)
      }
      return guess[length] * correction
    }

    let fits = 0
    let tooMany = count - from + 1
    let best: File | undefined
    let tries = 0
    while (tooMany - fits > 1) {
      let next = fits + 1
      if (tries < 3) {
        while (next < tooMany - 1 && guessFor(next + 1) <= limit) next++
      } else if (tooMany <= count - from) {
        // the guesses are not helping; halving always gets there
        next = Math.floor((fits + tooMany) / 2)
      } else {
        next = Math.min(tooMany - 1, fits + 2 ** (tries - 2))
      }
      const saved = await save(from, from + next)
      tries++
      correction *= saved.size / guessFor(next)
      if (saved.size <= limit) {
        fits = next
        best = saved
        // clearly no room for one more, so there is no need to try it
        if (next < tooMany - 1 && guessFor(next + 1) > limit * 1.05) break
      } else {
        tooMany = next
        if (next === 1) best = saved
      }
    }
    const length = Math.max(1, fits)
    parts.push({ file: best!, from, to: from + length })
    from += length
  }

  onProgress?.(count, count, 'Done')
  const digits = Math.max(2, String(parts.length).length)
  return parts.map((part, i) => {
    const name = `${base}-part-${String(i + 1).padStart(digits, '0')}.pdf`
    const single = part.to - part.from === 1
    return {
      file: new File([part.file], name, { type: 'application/pdf' }),
      ...source,
      note: single ? `page ${part.from + 1}` : `pages ${part.from + 1}-${part.to}`,
      warning:
        part.file.size > limit
          ? `Page ${part.from + 1} is ${overSize(part.file.size)} by itself, which is over the limit. Compress the PDF first to make it smaller.`
          : undefined,
    }
  })
}
