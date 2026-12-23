import type { TextRequest } from '@/workers/text.worker'
import { inWorker } from '../inWorker'
import type { ReplaceOptions } from './change/replace'
import type { TextInput, TextResult, TextWorkName } from './jobs'

const startWorker = () =>
  new Worker(new URL('../../workers/text.worker.ts', import.meta.url), { type: 'module' })

/** A pattern somebody wrote can take longer than the age of the universe. */
function limitOf(input: unknown) {
  const { job, options } = input as { job?: string; options?: Partial<ReplaceOptions> }
  if (job !== 'replace' || !options?.patterns) return undefined
  return {
    limitMs: 20_000,
    tooLong:
      'A pattern was still running after 20 seconds and was stopped. Look for a repeat inside a repeat, such as (a+)+',
  }
}

export function runText<N extends TextWorkName>(
  job: N,
  input: TextInput<N>,
  signal?: AbortSignal,
): Promise<TextResult<N>> {
  return inWorker<TextResult<N>>(startWorker, { job, input } satisfies TextRequest, {
    signal,
    failed: 'The work stopped before it was done. This may be too large here',
    ...limitOf(input),
  })
}
