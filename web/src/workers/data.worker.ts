import { jobs, type JobName } from '@/ops/data/jobs'

export interface DataRequest {
  job: JobName
  input: unknown
}

self.onmessage = async ({ data }: MessageEvent<DataRequest>) => {
  try {
    self.postMessage({ result: await jobs[data.job](data.input as never) })
  } catch (err) {
    self.postMessage({ error: err instanceof Error ? err.message : String(err) })
  }
}
