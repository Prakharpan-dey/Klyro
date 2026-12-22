import { jobs, startOf, type JobName, type TextJob } from '@/ops/data/jobs'

export interface DataRequest {
  job: JobName
  input: unknown
  /** only the start of the text it would write */
  start?: boolean
}

self.onmessage = async ({ data }: MessageEvent<DataRequest>) => {
  try {
    const result = data.start
      ? await startOf(data.job as TextJob, data.input)
      : await jobs[data.job](data.input as never)
    self.postMessage({ result })
  } catch (err) {
    self.postMessage({ error: err instanceof Error ? err.message : String(err) })
  }
}
