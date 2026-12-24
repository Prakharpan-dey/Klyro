import { jobs, type DesignJob } from '@/ops/design/jobs'
import type { WorkerReply } from '@/ops/inWorker'

export interface DesignRequest {
  job: DesignJob
  input: unknown
}

self.onmessage = async ({ data }: MessageEvent<DesignRequest>) => {
  let reply: WorkerReply
  try {
    reply = { result: await jobs[data.job](data.input as never) }
  } catch (err) {
    reply = { error: err instanceof Error ? err.message : String(err) }
  }
  self.postMessage(reply)
}
