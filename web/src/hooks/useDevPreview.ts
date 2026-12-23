import type { DevInput, DevJob, DevResult } from '@/ops/dev/jobs'
import { runDev } from '@/ops/dev/run'
import { usePreview } from './useJobPreview'

/** What a developer tool makes of its input, kept up to date off the page. */
export function useDevPreview<N extends DevJob>(
  job: N,
  input: DevInput<N> | undefined,
  pauseMs?: number,
) {
  return usePreview<DevInput<N>, DevResult<N>>(
    (each, signal) => runDev(job, each, signal),
    input,
    pauseMs,
  )
}
