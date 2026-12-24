import type { DesignRequest } from '@/workers/design.worker'
import { inWorker } from '../inWorker'
import type { DesignInput, DesignJob, DesignResult } from './jobs'

const startWorker = () =>
  new Worker(new URL('../../workers/design.worker.ts', import.meta.url), { type: 'module' })

export function runDesign<N extends DesignJob>(
  job: N,
  input: DesignInput<N>,
  signal?: AbortSignal,
): Promise<DesignResult<N>> {
  return inWorker<DesignResult<N>>(startWorker, { job, input } satisfies DesignRequest, {
    signal,
    failed: 'The work stopped before it was done. This may be too large here',
    limitMs: 60_000,
    tooLong: 'This was still running after a minute and was stopped',
  })
}
