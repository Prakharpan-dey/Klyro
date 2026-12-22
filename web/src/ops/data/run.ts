import type { JobInput, JobName, JobResult, TextJob, TextStart } from './jobs'
import type { DataRequest } from '@/workers/data.worker'

const startWorker = () =>
  new Worker(new URL('../../workers/data.worker.ts', import.meta.url), { type: 'module' })

/**
 * Work over a whole file, off the page. Each run gets a worker of its own:
 * ending the worker is the only way to stop work in the middle, and it hands
 * back all the memory a large file took.
 */
async function inWorker<T>(request: DataRequest, signal?: AbortSignal): Promise<T> {
  signal?.throwIfAborted()
  if (typeof Worker === 'undefined') {
    const { jobs, startOf } = await import('./jobs')
    const { job, input, start } = request
    return (await (start ? startOf(job as TextJob, input) : jobs[job](input as never))) as T
  }

  const worker = startWorker()
  let stop = () => {}
  try {
    return await new Promise<T>((resolve, reject) => {
      stop = () => reject(signal?.reason)
      signal?.addEventListener('abort', stop, { once: true })
      worker.onmessage = ({ data }) =>
        data.error === undefined ? resolve(data.result) : reject(new Error(data.error))
      // what a job throws comes back as a message; this is the worker itself failing
      worker.onerror = (event) => {
        event.preventDefault()
        reject(new Error('The work stopped before it was done. The file may be too large here'))
      }
      worker.postMessage(request)
    })
  } finally {
    signal?.removeEventListener('abort', stop)
    worker.terminate()
  }
}

export function runData<N extends JobName>(
  job: N,
  input: JobInput<N>,
  signal?: AbortSignal,
): Promise<JobResult<N>> {
  return inWorker({ job, input }, signal)
}

/** The start of the text a job would write, made by really doing it. */
export function runStart<N extends TextJob>(
  job: N,
  input: JobInput<N>,
  signal?: AbortSignal,
): Promise<TextStart> {
  return inWorker({ job, input, start: true }, signal)
}

/**
 * A worker that stays, for asking about one file again and again: what it read
 * the first time is still there. Questions are answered one after another.
 */
export class DataSession {
  private worker = typeof Worker === 'undefined' ? undefined : startWorker()
  private last: Promise<unknown> = Promise.resolve()

  ask<N extends JobName>(job: N, input: JobInput<N>): Promise<JobResult<N>> {
    const next = this.last.then(() => this.send(job, input))
    // one question that fails must not take the later ones with it
    this.last = next.catch(() => {})
    return next
  }

  private async send<N extends JobName>(job: N, input: JobInput<N>): Promise<JobResult<N>> {
    const { worker } = this
    if (!worker) return runData(job, input)
    return new Promise((resolve, reject) => {
      worker.onmessage = ({ data }) =>
        data.error === undefined ? resolve(data.result) : reject(new Error(data.error))
      worker.onerror = (event) => {
        event.preventDefault()
        reject(new Error('The file could not be read. It may be too large here'))
      }
      worker.postMessage({ job, input } satisfies DataRequest)
    })
  }

  close() {
    this.worker?.terminate()
  }
}
