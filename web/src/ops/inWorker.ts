/** What a worker sends back: the result, or what went wrong in words. */
export type WorkerReply = { result: unknown; error?: undefined } | { error: string }

interface Limits {
  signal?: AbortSignal
  /** said when the worker itself fails, which is nearly always memory */
  failed: string
  /** stop work that takes longer than this, and say so */
  limitMs?: number
  tooLong?: string
}

/**
 * One piece of work, off the page, in a worker of its own. Ending the worker is
 * the only way to stop work in the middle, and it hands back all the memory a
 * large file took.
 */
export async function inWorker<T>(
  start: () => Worker,
  request: unknown,
  { signal, failed, limitMs, tooLong }: Limits,
): Promise<T> {
  signal?.throwIfAborted()
  const worker = start()
  let stop = () => {}
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    return await new Promise<T>((resolve, reject) => {
      stop = () => reject(signal?.reason)
      signal?.addEventListener('abort', stop, { once: true })
      if (limitMs) timer = setTimeout(() => reject(new Error(tooLong)), limitMs)
      worker.onmessage = ({ data }: MessageEvent<WorkerReply>) =>
        data.error === undefined ? resolve(data.result as T) : reject(new Error(data.error))
      worker.onerror = (event) => {
        event.preventDefault()
        reject(new Error(failed))
      }
      worker.postMessage(request)
    })
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener('abort', stop)
    worker.terminate()
  }
}
