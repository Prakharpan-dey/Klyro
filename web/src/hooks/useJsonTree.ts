import { useCallback, useEffect, useMemo, useRef } from 'react'
import type { JobInput, JobName, JobResult } from '@/ops/data/jobs'
import { DataSession } from '@/ops/data/run'

type TreeJob = Extract<JobName, `tree${string}`>
type Ask = <N extends TreeJob>(
  job: N,
  question: Omit<JobInput<N>, 'id' | 'file'>,
) => Promise<JobResult<N>>

/**
 * Asks about one JSON file, which is read once and then kept open in the
 * background until another takes its place.
 */
export function useJsonTree(file: File | undefined): Ask | undefined {
  const session = useRef<{ id: string; talk: DataSession }>(undefined)
  const id = useMemo(() => (file ? crypto.randomUUID() : ''), [file])

  useEffect(
    () => () => {
      session.current?.talk.close()
      session.current = undefined
    },
    [id],
  )

  const ask = useCallback<Ask>(
    (job, question) => {
      if (session.current?.id !== id) {
        session.current?.talk.close()
        session.current = { id, talk: new DataSession() }
      }
      return session.current.talk.ask(job, { ...question, id, file } as never)
    },
    [id, file],
  )
  return file && ask
}
