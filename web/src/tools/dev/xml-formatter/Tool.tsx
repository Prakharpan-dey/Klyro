import { useState } from 'react'
import { Field } from '@/components/console/Field'
import { Segmented } from '@/components/console/Segmented'
import { TextToolLayout } from '@/components/tool/TextToolLayout'
import { IndentField, type Indent } from '../_shared/IndentField'
import { meta } from './meta'

export default function XmlFormatterTool() {
  const [way, setWay] = useState<'tidy' | 'small'>('tidy')
  const [indent, setIndent] = useState<Indent>('2')
  const small = way === 'small'

  return (
    <TextToolLayout
      meta={meta}
      job="xml"
      options={{ small, indent: indent === 'tab' ? '\t' : ' '.repeat(Number(indent)) }}
      pastedName="pasted.xml"
      pasteLabel="Or paste the XML"
      placeholder={'<note><to>Asha</to><text>See you at 6</text></note>'}
      intakeHint="An .xml, .svg, .rss or similar file. Or paste the XML instead."
      empty="Add a file or paste some XML, and it is checked and shown here."
      runLabel={small ? 'SAVE SMALL XML' : 'SAVE TIDY XML'}
      before={
        <Field label="Make it">
          <Segmented
            label="Make it"
            value={way}
            onChange={setWay}
            options={[
              { value: 'tidy', label: 'Tidy' },
              { value: 'small', label: 'Small' },
            ]}
          />
        </Field>
      }
      after={
        small ? (
          <p className="font-sans text-[12px] leading-relaxed text-faint">
            Comments and the spaces between tags go. Spaces next to text stay, as they can mean
            something.
          </p>
        ) : (
          <IndentField value={indent} onChange={setIndent} />
        )
      }
    />
  )
}
