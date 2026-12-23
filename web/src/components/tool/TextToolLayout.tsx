import type { DevInput, DevOptions, DevTextJob } from '@/ops/dev/jobs'
import { runDev } from '@/ops/dev/run'
import { TextWorkLayout, type TextRunner, type TextWorkProps } from './TextWorkLayout'

const runner: TextRunner = {
  start: (input, signal) => runDev('start', input as DevInput<'start'>, signal),
  save: (input, signal) => runDev('save', input as DevInput<'save'>, signal),
}

/** Text in, text out, by one of the text jobs in ops/dev/jobs.ts. */
export function TextToolLayout<N extends DevTextJob>(props: TextWorkProps<N, DevOptions<N>>) {
  return <TextWorkLayout {...props} runner={runner} />
}
