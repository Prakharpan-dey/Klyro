import { useDeferredValue, useMemo, useState } from 'react'
import { readHead } from '@/ops/data/source'
import { useFileRead } from './useFileRead'
import type { useToolFiles } from './useToolFiles'

/**
 * What a data tool works on: the files added, or else the text pasted in,
 * treated as a file so that nothing further on has to know the difference.
 */
export function useDataInput(files: ReturnType<typeof useToolFiles>, pastedName: string) {
  const [pasted, setPasted] = useState('')
  // typing stays smooth while the preview catches up
  const settled = useDeferredValue(pasted)
  const staged = files.list

  const sources = useMemo(() => {
    if (staged.length) return staged
    return settled.trim() ? [new File([settled], pastedName)] : []
  }, [staged, settled, pastedName])

  // previews show one file, and that needs no more than its start
  const first = useMemo(() => sources.slice(0, 1), [sources])
  const read = useFileRead(first, readHead).get(first[0])

  return {
    sources,
    head: read?.value,
    error: read?.error,
    pasted,
    setPasted,
    /** files come first, so the box is of no use while there are any */
    canPaste: !staged.length,
  }
}
