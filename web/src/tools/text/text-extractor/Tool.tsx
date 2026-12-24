import { useState } from 'react'
import { Choices } from '@/components/tool/Choices'
import { SwitchRow } from '@/components/tool/SwitchRow'
import { EXTRACT_KINDS, type ExtractKind } from '@/ops/text/find/extract'
import { TextJobLayout } from '../_shared/TextJobLayout'
import { meta } from './meta'

export default function TextExtractorTool() {
  const [kinds, setKinds] = useState<ExtractKind[]>(['email', 'link', 'phone'])
  const [once, setOnce] = useState(true)
  const [sort, setSort] = useState(false)
  const [table, setTable] = useState(false)

  return (
    <TextJobLayout
      meta={meta}
      job="extract"
      options={kinds.length ? { kinds, once, sort, table } : undefined}
      problem={kinds.length ? undefined : 'Pick at least one thing to look for'}
      pastedName="text.txt"
      pasteLabel="Or paste the text"
      placeholder="Write to asha@example.com or call +91 98765 43210"
      intakeHint="Any text file, such as an email, a log or a saved page."
      empty="Add a file or paste some text, and what is found shows here."
      runLabel="SAVE WHAT IS FOUND"
      prose
      before={
        <>
          <Choices label="Look for" options={EXTRACT_KINDS} picked={kinds} onChange={setKinds} />
          <div className="flex flex-col gap-2.5">
            {!table && (
              <SwitchRow id="te-once" label="Each one once" checked={once} onChange={setOnce} />
            )}
            <SwitchRow id="te-sort" label="Sort them" checked={sort} onChange={setSort} />
            <SwitchRow
              id="te-table"
              label="As a table, with how often each is there"
              checked={table}
              onChange={setTable}
            />
          </div>
        </>
      }
    />
  )
}
