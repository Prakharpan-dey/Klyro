import { useEffect, useState } from 'react'

/**
 * The result of quick work that has to be waited for, such as the browser's own
 * encryption. `key` says when to do it again; answers to older ones are dropped.
 */
export function useAsync<T>(work: () => Promise<T>, key: string) {
  const [made, setMade] = useState<{ key: string; value?: T; error?: string }>()
  useEffect(() => {
    let live = true
    work().then(
      (value) => live && setMade({ key, value }),
      (err: unknown) =>
        live && setMade({ key, error: err instanceof Error ? err.message : String(err) }),
    )
    return () => {
      live = false
    }
    // the key stands for everything the work reads
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])
  return made?.key === key ? made : undefined
}
