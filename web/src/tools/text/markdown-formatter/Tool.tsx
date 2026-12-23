import { useState } from 'react'
import { Field } from '@/components/console/Field'
import { Segmented } from '@/components/console/Segmented'
import { NumberField } from '@/components/tool/NumberField'
import { numberIn } from '@/lib/numberIn'
import type { MarkdownStyle } from '@/ops/text/markdown/format'
import { TextJobLayout } from '../_shared/TextJobLayout'
import { meta } from './meta'

export default function MarkdownFormatterTool() {
  const [wrap, setWrap] = useState<MarkdownStyle['wrap']>('preserve')
  const [width, setWidth] = useState('80')
  const size = numberIn(width, 20, 400)
  const right = wrap !== 'always' || size

  return (
    <TextJobLayout
      meta={meta}
      job="markdownFormat"
      options={right ? { wrap, width: size ?? 80 } : undefined}
      problem={right ? undefined : 'The width has to be from 20 to 400'}
      prose
      pastedName="page.md"
      pasteLabel="Or paste the Markdown"
      placeholder={'* one\n* two\n\n|a|b|\n|-|-|\n|1|2|'}
      intakeHint="One or more .md files. Or paste the Markdown instead."
      empty="Add a file or paste some Markdown, and the tidy text shows here."
      runLabel="SAVE TIDY MARKDOWN"
      before={
        <>
          <Field label="Lines in paragraphs">
            <Segmented
              label="Lines in paragraphs"
              value={wrap}
              onChange={setWrap}
              options={[
                { value: 'preserve', label: 'Leave' },
                { value: 'always', label: 'Break' },
                { value: 'never', label: 'Join' },
              ]}
            />
          </Field>
          {wrap === 'always' && (
            <NumberField
              id="mf-width"
              label="Longest line"
              value={width}
              onChange={setWidth}
              low={20}
              high={400}
            />
          )}
        </>
      }
    />
  )
}
