import { useState } from 'react'
import { Field } from '@/components/console/Field'
import { Segmented } from '@/components/console/Segmented'
import { SwitchRow } from '@/components/tool/SwitchRow'
import type { WriteOptions } from '@/ops/text/markdown/write'
import { TextJobLayout } from '../_shared/TextJobLayout'
import { meta } from './meta'

export default function HtmlToMarkdownTool() {
  const [bullet, setBullet] = useState<WriteOptions['bullet']>('-')
  const [emphasis, setEmphasis] = useState<WriteOptions['emphasis']>('*')
  const [pictures, setPictures] = useState(true)

  return (
    <TextJobLayout
      meta={meta}
      job="htmlMarkdown"
      options={{ bullet, emphasis, pictures }}
      prose
      pasteHtml
      pastedName="page.html"
      pasteLabel="Or paste a part of a web page, or HTML"
      placeholder="Copy something from a web page or Google Docs and paste it here"
      intakeHint="A saved web page. Or paste a part of one instead."
      empty="Add a file or paste a part of a web page, and the Markdown shows here."
      runLabel="SAVE AS MARKDOWN"
      after={
        <>
          <Field label="Bullets">
            <Segmented
              label="Bullets"
              value={bullet}
              onChange={setBullet}
              options={[
                { value: '-', label: '-' },
                { value: '*', label: '*' },
                { value: '+', label: '+' },
              ]}
            />
          </Field>
          <Field label="Italic">
            <Segmented
              label="Italic"
              value={emphasis}
              onChange={setEmphasis}
              options={[
                { value: '*', label: '*words*' },
                { value: '_', label: '_words_' },
              ]}
            />
          </Field>
          <SwitchRow
            id="hm-pictures"
            label="Links to pictures"
            checked={pictures}
            onChange={setPictures}
          />
        </>
      }
    />
  )
}
