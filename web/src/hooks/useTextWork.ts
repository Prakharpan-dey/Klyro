import type { TextInput, TextResult, TextWorkName } from '@/ops/text/jobs'
import { runText } from '@/ops/text/run'
import { usePreview } from './useJobPreview'

/** What a text tool makes of what is typed, kept up to date off the page. */
export function useTextWork<N extends TextWorkName>(job: N, input: TextInput<N> | undefined) {
  return usePreview<TextInput<N>, TextResult<N>>(
    (each, signal) => runText(job, each, signal),
    input,
  )
}
