import { useState } from 'react'
import type { DelimiterChoice } from '@/components/tool/DelimiterField'
import type { useDataInput } from './useDataInput'
import type { useToolFiles } from './useToolFiles'

/**
 * Calls back when the first table is a different one, or is read differently:
 * columns picked for the last one may not be in it. Typing further rows under
 * the same first line leaves the choices alone.
 */
export function useNewTable(
  files: ReturnType<typeof useToolFiles>,
  input: ReturnType<typeof useDataInput>,
  hasHeader: boolean,
  choice: DelimiterChoice,
  onNew: () => void,
) {
  const first = files.files[0]?.id ?? input.pasted.split('\n', 1)[0]
  const key = `${first}|${hasHeader}|${choice}`
  const [last, setLast] = useState(key)
  if (key === last) return
  setLast(key)
  onNew()
}
