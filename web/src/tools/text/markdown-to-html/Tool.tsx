import { useState } from 'react'
import { Field } from '@/components/console/Field'
import { Segmented } from '@/components/console/Segmented'
import { SwitchRow } from '@/components/tool/SwitchRow'
import { TextJobLayout } from '../_shared/TextJobLayout'
import { meta } from './meta'

export default function MarkdownToHtmlTool() {
  const [what, setWhat] = useState<'piece' | 'page'>('piece')
  const [ids, setIds] = useState(false)
  const [html, setHtml] = useState(true)

  return (
    <TextJobLayout
      meta={meta}
      job="markdownHtml"
      options={{ page: what === 'page', ids, html }}
      prose
      pastedName="page.md"
      pasteLabel="Or paste the Markdown"
      placeholder={'# Hello\n\nSome **bold** words'}
      intakeHint="One or more .md files. Or paste the Markdown instead."
      empty="Add a file or paste some Markdown, and the HTML shows here."
      runLabel="SAVE AS HTML"
      before={
        <Field label="Make">
          <Segmented
            label="Make"
            value={what}
            onChange={setWhat}
            options={[
              { value: 'piece', label: 'A piece' },
              { value: 'page', label: 'A whole page' },
            ]}
          />
        </Field>
      }
      after={
        <div className="flex flex-col gap-2.5">
          <SwitchRow
            id="mh-ids"
            label="Headings that links can lead to"
            checked={ids}
            onChange={setIds}
          />
          <SwitchRow
            id="mh-html"
            label="Let HTML in the Markdown through"
            checked={html}
            onChange={setHtml}
          />
        </div>
      }
    />
  )
}
