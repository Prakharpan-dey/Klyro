import type { WorkerReply } from '@/ops/inWorker'
import { jobs, type TextWorkName } from '@/ops/text/jobs'

export interface TextRequest {
  job: TextWorkName
  input: unknown
}

self.onmessage = async ({ data }: MessageEvent<TextRequest>) => {
  let reply: WorkerReply
  try {
    reply = { result: await jobs[data.job](data.input as never) }
  } catch (err) {
    reply = { error: err instanceof Error ? err.message : String(err) }
  }
  self.postMessage(reply)
}
