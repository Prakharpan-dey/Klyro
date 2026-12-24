import { useSyncExternalStore } from 'react'

/** One recording or photo. */
export interface Take {
  id: number
  name: string
  saved: boolean
  url: string
  blob: Blob
  ending: string
  seconds?: number
  photo?: boolean
}

/**
 * Kept for as long as the tab is open, and not only while the tool is: going to
 * another tool to look something up must not cost anybody a recording.
 */
let takes: Take[] = []
let count = 0
const listeners = new Set<() => void>()

/** Closing the tab is what would lose them. */
const warn = (event: BeforeUnloadEvent) => event.preventDefault()
function set(next: Take[]) {
  takes = next
  // the listener is only there when it is needed, as it keeps pages from being restored quickly
  if (takes.some((take) => !take.saved)) addEventListener('beforeunload', warn)
  else removeEventListener('beforeunload', warn)
  for (const listener of listeners) listener()
}

export const keepTake = (made: Pick<Take, 'blob' | 'ending' | 'seconds' | 'photo' | 'name'>) =>
  set([{ ...made, id: ++count, saved: false, url: URL.createObjectURL(made.blob) }, ...takes])

export const changeTake = (id: number, value: Partial<Take>) =>
  set(takes.map((take) => (take.id === id ? { ...take, ...value } : take)))

export function dropTake(id: number) {
  const gone = takes.find((take) => take.id === id)
  if (gone) URL.revokeObjectURL(gone.url)
  set(takes.filter((take) => take.id !== id))
}

export const useTakes = () =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => takes,
  )
