import { useEffect, useRef, useState } from 'react'
import { readPageSizes, type Size } from '@/ops/pdf/core/margins'

/**
 * The size of every page of every file, as the reader sees them. A file is
 * missing until it has been read, and null when it cannot be.
 */
export function usePageSizes(files: File[]): Map<File, Size[] | null> {
  const [sizes, setSizes] = useState(() => new Map<File, Size[] | null>())
  const started = useRef(new WeakSet<File>())

  useEffect(() => {
    for (const file of files) {
      if (started.current.has(file)) continue
      started.current.add(file)
      void readPageSizes(file)
        .catch(() => null)
        .then((found) => setSizes((all) => new Map(all).set(file, found)))
    }
  }, [files])

  return sizes
}
