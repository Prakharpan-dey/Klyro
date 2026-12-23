import { inWorker } from '../inWorker'
import type { DevRequest } from '@/workers/dev.worker'
import type { DevInput, DevJob, DevResult } from './jobs'

const startWorker = () =>
  new Worker(new URL('../../workers/dev.worker.ts', import.meta.url), { type: 'module' })

/** A pattern can take longer than the age of the universe, so work with one has a limit. */
function limitOf(job: DevJob, input: unknown): { limitMs: number; tooLong: string } | undefined {
  if (job === 'regex') {
    return {
      limitMs: 4000,
      tooLong:
        'This pattern was still running after 4 seconds and was stopped. Look for a repeat inside a repeat, such as (a+)+',
    }
  }
  if ((input as { job?: string }).job === 'jsonPath') {
    return {
      limitMs: 20_000,
      tooLong:
        'This was still running after 20 seconds and was stopped. A pattern in match() or search() with a repeat inside a repeat, such as (a+)+, can go on for ever',
    }
  }
}

export function runDev<N extends DevJob>(
  job: N,
  input: DevInput<N>,
  signal?: AbortSignal,
): Promise<DevResult<N>> {
  return inWorker<DevResult<N>>(startWorker, { job, input } satisfies DevRequest, {
    signal,
    failed: 'The work stopped before it was done. This may be too large here',
    ...limitOf(job, input),
  })
}
