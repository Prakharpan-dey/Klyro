import { useState } from 'react'
import { Field } from '@/components/console/Field'
import { Segmented } from '@/components/console/Segmented'
import { SwitchRow } from '@/components/tool/SwitchRow'
import type { MarkdownTableOptions } from '@/ops/text/markdown/table'
import { TextJobLayout } from '../_shared/TextJobLayout'
import { meta } from './meta'

export default function MarkdownTableTool() {
  const [align, setAlign] = useState<MarkdownTableOptions['align']>('keep')
  const [heading, setHeading] = useState(true)

  return (
    <TextJobLayout
      meta={meta}
      job="markdownTable"
      options={{ align, heading }}
      pastedName="table.txt"
      pasteLabel="Or paste cells, CSV or a Markdown table"
      placeholder={'Item\tPrice\nPen\t4\nBag\t40'}
      intakeHint="A .csv or .md file. Or copy the cells from a spreadsheet and paste them."
      empty="Paste some cells, and the table shows here."
      runLabel="SAVE THE TABLE"
      after={
        <>
          <Field label="Columns">
            <Segmented
              label="Columns"
              value={align}
              onChange={setAlign}
              options={[
                { value: 'keep', label: 'Auto' },
                { value: 'left', label: 'Left' },
                { value: 'center', label: 'Middle' },
                { value: 'right', label: 'Right' },
              ]}
            />
            <p className="font-sans text-[12px] leading-relaxed text-faint">
              Auto puts numbers on the right, and leaves a Markdown table the way it was.
            </p>
          </Field>
          <SwitchRow
            id="mt-heading"
            label="The first row holds the names"
            checked={heading}
            onChange={setHeading}
          />
        </>
      }
    />
  )
}
