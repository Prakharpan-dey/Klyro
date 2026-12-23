import { useMemo } from 'react'
import type { DelimiterChoice } from '@/components/tool/DelimiterField'
import { readTable } from '@/ops/data/table/read'
import type { useDataInput } from './useDataInput'

/** The start of the first table, read again whenever the separator changes. */
export function useTableHead(input: ReturnType<typeof useDataInput>, choice: DelimiterChoice) {
  const { head, error } = input
  const delimiter = choice === 'auto' ? undefined : choice

  const table = useMemo(() => {
    if (!head) return undefined
    const read = readTable(head.text, delimiter)
    // the part that was read most likely stops in the middle of a row
    if (head.partial && read.rows.length > 1) read.rows.pop()
    return read
  }, [head, delimiter])

  const empty = table && !table.rows.length
  return {
    table: empty ? undefined : table,
    partial: Boolean(head?.partial),
    /** said before anything is made of the file */
    notes: head?.note ? [head.note] : [],
    problem: error ?? (empty ? 'There is nothing in this file' : undefined),
    /** undefined when it is to be found from the file */
    delimiter,
  }
}
