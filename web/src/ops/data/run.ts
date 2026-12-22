import type { OutputFile } from '../types'
import type { JobName, Jobs } from './jobs'

/**
 * Runs one job over a whole file, off the page. Each run gets a worker of its
 * own: ending the worker is the only way to stop work in the middle, and it
 * hands back all the memory a large file took.
 */
export async function runData<N extends JobName>(
  job: N,
  input: Parameters<Jobs[N]>[0],
  signal?: AbortSignal,
): Promise<OutputFile[]> {
  signal?.throwIfAborted()
  if (typeof Worker === 'undefined') {
    const { jobs } = await import('./jobs')
    return jobs[job](input)
  }

  const worker = new Worker(new URL('../../workers/data.worker.ts', import.meta.url), {
    type: 'module',
  })
  let stop = () => {}
  try {
    return await new Promise<OutputFile[]>((resolve, reject) => {
      stop = () => reject(signal?.reason)
      signal?.addEventListener('abort', stop, { once: true })
      worker.onmessage = ({ data }) =>
        data.error === undefined ? resolve(data.result) : reject(new Error(data.error))
      // what a job throws comes back as a message; this is the worker itself failing
      worker.onerror = (event) => {
        event.preventDefault()
        reject(new Error('The work stopped before it was done. The file may be too large here'))
      }
      worker.postMessage({ job, input })
    })
  } finally {
    signal?.removeEventListener('abort', stop)
    worker.terminate()
  }
}
