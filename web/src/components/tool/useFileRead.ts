import { useEffect, useRef, useState } from 'react'

export type FileRead<T> = { value: T; error?: undefined } | { value?: undefined; error: string }

/**
 * Reads each file once, as soon as it is added, and keeps the answer by file.
 * A file without an entry is still being read. `read` must not change between
 * renders.
 */
export function useFileRead<T>(files: File[], read: (file: File) => Promise<T>) {
  const [done, setDone] = useState(() => new Map<File, FileRead<T>>())
  const present = useRef(new Set<File>())
  const started = useRef(new Set<File>())

  useEffect(() => {
    present.current = new Set(files)
    for (const file of started.current) {
      if (!present.current.has(file)) started.current.delete(file)
    }
    const store = (file: File, result: FileRead<T>) =>
      setDone((prev) => {
        // what was read from files no longer in the list is let go here
        const next = new Map([...prev].filter(([f]) => present.current.has(f)))
        if (present.current.has(file)) next.set(file, result)
        return next
      })
    for (const file of files) {
      if (started.current.has(file)) continue
      started.current.add(file)
      read(file).then(
        (value) => store(file, { value }),
        (err) => store(file, { error: err instanceof Error ? err.message : String(err) }),
      )
    }
  }, [files, read])

  return done
}
