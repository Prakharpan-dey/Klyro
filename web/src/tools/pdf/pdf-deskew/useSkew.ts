import { useCallback, useEffect, useRef, useState } from 'react'
import { findSkew, type PageSkew } from '@/ops/pdf/optimise/deskew'
import type { Progress } from '@/ops/types'

export interface FileSkew {
  pages: Record<number, PageSkew>
  /** unknown until the first page has been measured */
  total?: number
  error?: string
}

const NOTHING: FileSkew = { pages: {} }

/**
 * What is known about each file's pages, filled in as they are measured.
 *
 * Measuring starts by itself for the file on show, and stops while `paused`.
 * What was found stays, so the run only has to measure what is missing.
 */
export function useSkew(file: File | undefined, paused: boolean) {
  const [found, setFound] = useState<ReadonlyMap<File, FileSkew>>(new Map())
  const latest = useRef(found)
  useEffect(() => {
    latest.current = found
  })

  const record = useCallback((target: File, change: (old: FileSkew) => FileSkew) => {
    setFound((all) => new Map(all).set(target, change(all.get(target) ?? NOTHING)))
  }, [])

  const measure = useCallback(
    (target: File, signal: AbortSignal, onProgress?: Progress) =>
      findSkew(target, {
        onProgress,
        known: latest.current.get(target)?.pages,
        signal,
        onPage: (index, page, total) =>
          record(target, (old) => ({ total, pages: { ...old.pages, [index]: page } })),
      }),
    [record],
  )

  useEffect(() => {
    if (!file || paused) return
    const stop = new AbortController()
    measure(file, stop.signal).catch((e: unknown) => {
      if (stop.signal.aborted) return
      const error = e instanceof Error ? e.message : String(e)
      record(file, (old) => ({ ...old, error }))
    })
    return () => stop.abort()
  }, [file, paused, measure, record])

  return { found, measure }
}
