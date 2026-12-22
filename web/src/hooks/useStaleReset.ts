import { useEffect, useRef } from 'react'
import { toast } from 'sonner'

/**
 * Takes the finished files away once a setting they were made with changes, so
 * what is on offer always matches what is on screen. Files are compared by
 * identity, and plain objects by what is in them.
 *
 * A change made while a run is going counts too: the files that come out were
 * made with the old settings, so they are not offered under the new ones.
 */
export function useStaleReset(job: { status: string; reset: () => void }, settings: unknown[]) {
  const { status, reset } = job
  const last = useRef(settings)
  const during = useRef(false)

  useEffect(() => {
    const same = settings.every((value, i) => isSame(value, last.current[i]))
    if (status === 'running') {
      during.current = !same
      return
    }
    last.current = settings
    if (same) return
    reset()
    if (during.current && status === 'done') {
      toast.warning('A setting changed during the run, so its result was dropped. Run it again')
    }
    during.current = false
  })
}

export function isSame(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true
  if (a instanceof Blob || b instanceof Blob || a instanceof Map || b instanceof Map) return false
  return JSON.stringify(a) === JSON.stringify(b)
}
