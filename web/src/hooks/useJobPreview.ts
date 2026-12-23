import { useEffect, useState } from 'react'
import type { JobInput, JobName, JobResult, TextJob, TextStart } from '@/ops/data/jobs'
import { runData, runStart } from '@/ops/data/run'

/** Typing pauses this long before a preview starts, so not every key makes one. */
const PAUSE_MS = 250

/**
 * A preview that needs the whole file, made off the page. The last one stays
 * until the next is ready, and one that is out of date before it is done is
 * stopped. `input` must keep its identity between renders while it is the same.
 */
export function usePreview<I, R>(
  make: (input: I, signal: AbortSignal) => Promise<R>,
  input: I | undefined,
  pauseMs = PAUSE_MS,
): { value?: R; error?: string; busy: boolean } {
  const [made, setMade] = useState<{ input: I; value?: R; error?: string }>()

  useEffect(() => {
    if (!input) return
    const control = new AbortController()
    const { signal } = control
    const timer = setTimeout(() => {
      make(input, signal).then(
        (value) => signal.aborted || setMade({ input, value }),
        (err: unknown) =>
          signal.aborted ||
          setMade((last) => ({
            input,
            value: last?.value,
            error: err instanceof Error ? err.message : String(err),
          })),
      )
    }, pauseMs)
    return () => {
      clearTimeout(timer)
      control.abort()
    }
    // `make` only wraps a job's name, which a tool never changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [input])

  if (!input) return { busy: false }
  const current = made?.input === input
  return { value: made?.value, error: current ? made.error : undefined, busy: !current }
}

export function useJobPreview<N extends JobName>(job: N, input: JobInput<N> | undefined) {
  return usePreview<JobInput<N>, JobResult<N>>((each, signal) => runData(job, each, signal), input)
}

/** The start of the text a job would write. */
export function useTextPreview<N extends TextJob>(job: N, input: JobInput<N> | undefined) {
  return usePreview<JobInput<N>, TextStart>((each, signal) => runStart(job, each, signal), input)
}
