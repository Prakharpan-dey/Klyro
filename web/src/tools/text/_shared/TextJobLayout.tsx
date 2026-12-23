import {
  TextWorkLayout,
  type TextRunner,
  type TextWorkProps,
} from '@/components/tool/TextWorkLayout'
import type { TextInput, TextJob, TextOptions } from '@/ops/text/jobs'
import { runText } from '@/ops/text/run'

const runner: TextRunner = {
  start: (input, signal) => runText('start', input as TextInput<'start'>, signal),
  save: (input, signal) => runText('save', input as TextInput<'save'>, signal),
}

/** Text in, text out, by one of the text jobs in ops/text/jobs.ts. */
export function TextJobLayout<N extends TextJob>(props: TextWorkProps<N, TextOptions<N>>) {
  return <TextWorkLayout {...props} runner={runner} />
}
