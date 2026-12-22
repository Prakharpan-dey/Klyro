import { useMemo, useState } from 'react'
import type { Delimiter } from '@/ops/data/table/read'
import type { TableStyle } from '@/ops/data/table/write'

/** How a tool writes its CSV; CsvStyleFields shows the controls. */
export function useCsvStyle(start: Delimiter = ',') {
  const [delimiter, setDelimiter] = useState<Delimiter>(start)
  const [mark, setMark] = useState(false)
  const [safe, setSafe] = useState(false)
  const style: TableStyle = useMemo(() => ({ delimiter, mark, safe }), [delimiter, mark, safe])
  return { style, setDelimiter, setMark, setSafe }
}
